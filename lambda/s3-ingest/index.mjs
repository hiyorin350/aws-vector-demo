import { createHash } from "node:crypto"
import { createTextEmbedding } from "./lib/bedrock.mjs"
import {
  buildDocumentTitle,
  extractDocumentText,
  inferCategoryFromKey,
  isSupportedTextDocument,
  parseConfiguredSuffixes,
} from "./lib/documents.mjs"
import { getJsonObject, getObjectText, putJsonObject, deleteObject } from "./lib/s3-object.mjs"
import { splitIntoChunks } from "./lib/chunking.mjs"
import { deleteVectors, getIndex, putVectors } from "./lib/s3vectors.mjs"

const TITAN_DIMENSIONS = [256, 512, 1024]
const VECTOR_BATCH_SIZE = 50
const MANIFEST_VERSION = 1
const indexCache = new Map()

function requiredEnvironment(name) {
  const value = process.env[name]?.trim()
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`)
  }
  return value
}

function parsePositiveInteger(value, fallback) {
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return fallback
  }
  return Math.floor(parsed)
}

function normalizePrefix(value, fallback) {
  const normalized = String(value || fallback || "")
    .trim()
    .replace(/^\/+|\/+$/g, "")

  return normalized ? `${normalized}/` : ""
}

function loadConfig(record) {
  return {
    region: String(record?.awsRegion || process.env.AWS_REGION || "").trim(),
    vectorBucketName: requiredEnvironment("AWS_VECTOR_BUCKET_NAME"),
    indexName: requiredEnvironment("AWS_VECTOR_INDEX_NAME"),
    modelId: process.env.AWS_BEDROCK_EMBED_MODEL_ID?.trim() || "amazon.titan-embed-text-v2:0",
    sourcePrefix: normalizePrefix(process.env.S3_INGEST_SOURCE_PREFIX, ""),
    manifestPrefix: normalizePrefix(
      process.env.S3_INGEST_MANIFEST_PREFIX,
      "_vector-manifests"
    ),
    supportedSuffixes: parseConfiguredSuffixes(process.env.S3_INGEST_SUFFIXES),
    chunkTargetChars: parsePositiveInteger(process.env.S3_INGEST_CHUNK_TARGET_CHARS, 600),
    chunkOverlapChars: parsePositiveInteger(process.env.S3_INGEST_CHUNK_OVERLAP_CHARS, 100),
  }
}

function credentialsFromEnvironment() {
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID?.trim()
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY?.trim()

  if (!accessKeyId || !secretAccessKey) {
    throw new Error("AWS credentials were not provided to the Lambda runtime.")
  }

  return {
    accessKeyId,
    secretAccessKey,
    sessionToken: process.env.AWS_SESSION_TOKEN?.trim() || undefined,
  }
}

function decodeS3Key(value) {
  return decodeURIComponent(String(value || "").replace(/\+/g, " "))
}

function documentIdForObject(bucketName, key) {
  return createHash("sha256").update(`${bucketName}\n${key}`).digest("hex")
}

function manifestKeyForDocument(manifestPrefix, bucketName, key) {
  return `${manifestPrefix}${documentIdForObject(bucketName, key)}.json`
}

function vectorKeyForChunk(docId, index) {
  return `${docId}:${String(index + 1).padStart(4, "0")}`
}

function sourceUri(bucketName, key) {
  return `s3://${bucketName}/${key}`
}

function keyStartsWith(key, prefix) {
  if (!prefix) {
    return true
  }

  return key.startsWith(prefix)
}

function splitIntoBatches(items, size) {
  const batches = []
  for (let index = 0; index < items.length; index += size) {
    batches.push(items.slice(index, index + size))
  }
  return batches
}

async function getIndexDetail(config, credentials) {
  const cacheKey = `${config.region}:${config.vectorBucketName}:${config.indexName}`
  if (!indexCache.has(cacheKey)) {
    indexCache.set(
      cacheKey,
      getIndex({
        region: config.region,
        bucketName: config.vectorBucketName,
        indexName: config.indexName,
        credentials,
      }).then((response) => response.index || {})
    )
  }

  return indexCache.get(cacheKey)
}

function ensureSupportedIndex(index) {
  if (!TITAN_DIMENSIONS.includes(Number(index.dimension))) {
    throw new Error(
      `Index dimension ${index.dimension} is not compatible with Titan Text Embeddings V2.`
    )
  }
}

async function readManifest({ region, bucketName, key, credentials }) {
  try {
    return await getJsonObject({ region, bucketName, key, credentials })
  } catch (error) {
    if (String(error.message || "").startsWith("HTTP 404")) {
      return null
    }
    throw error
  }
}

async function deleteVectorKeys({ config, credentials, keys }) {
  if (!keys.length) {
    return
  }

  for (const batch of splitIntoBatches(keys, VECTOR_BATCH_SIZE)) {
    await deleteVectors({
      region: config.region,
      bucketName: config.vectorBucketName,
      indexName: config.indexName,
      keys: batch,
      credentials,
    })
  }
}

async function putVectorBatch({ config, credentials, vectors }) {
  if (!vectors.length) {
    return
  }

  for (const batch of splitIntoBatches(vectors, VECTOR_BATCH_SIZE)) {
    await putVectors({
      region: config.region,
      bucketName: config.vectorBucketName,
      indexName: config.indexName,
      vectors: batch,
      credentials,
    })
  }
}

async function embedChunks({ chunks, index, config, credentials, baseMetadata, docId }) {
  const vectors = []

  for (const chunk of chunks) {
    const embedding = await createTextEmbedding({
      text: chunk.text,
      region: config.region,
      dimension: index.dimension,
      credentials,
      modelId: config.modelId,
      normalize: true,
    })

    vectors.push({
      key: vectorKeyForChunk(docId, chunk.index),
      data: {
        float32: embedding,
      },
      metadata: {
        ...baseMetadata,
        source_text: chunk.text,
        chunk_index: chunk.index + 1,
        chunk_count: chunks.length,
      },
    })
  }

  return vectors
}

async function handleObjectCreated(record, config, credentials) {
  const bucketName = record.s3.bucket.name
  const key = decodeS3Key(record.s3.object.key)

  if (keyStartsWith(key, config.manifestPrefix)) {
    return {
      action: "ignored",
      reason: "manifest object",
      key,
    }
  }

  if (!keyStartsWith(key, config.sourcePrefix)) {
    return {
      action: "ignored",
      reason: "outside configured prefix",
      key,
    }
  }

  const source = await getObjectText({
    region: config.region,
    bucketName,
    key,
    credentials,
  })

  if (
    !isSupportedTextDocument({
      key,
      contentType: source.contentType,
      supportedSuffixes: config.supportedSuffixes,
    })
  ) {
    return {
      action: "ignored",
      reason: "unsupported content type",
      key,
      contentType: source.contentType || null,
    }
  }

  const docId = documentIdForObject(bucketName, key)
  const manifestKey = manifestKeyForDocument(config.manifestPrefix, bucketName, key)
  const manifest = await readManifest({
    region: config.region,
    bucketName,
    key: manifestKey,
    credentials,
  })
  const existingKeys = Array.isArray(manifest?.vectorKeys) ? manifest.vectorKeys : []

  const text = extractDocumentText({
    key,
    contentType: source.contentType,
    body: source.body,
  })
  const chunks = splitIntoChunks(text, {
    targetChars: config.chunkTargetChars,
    overlapChars: config.chunkOverlapChars,
  })

  if (!chunks.length) {
    await deleteVectorKeys({ config, credentials, keys: existingKeys })
    if (manifest) {
      await deleteObject({
        region: config.region,
        bucketName,
        key: manifestKey,
        credentials,
      })
    }

    return {
      action: "deleted",
      reason: "document produced no text chunks",
      key,
      deletedVectors: existingKeys.length,
    }
  }

  const index = await getIndexDetail(config, credentials)
  ensureSupportedIndex(index)

  const now = new Date().toISOString()
  const baseMetadata = {
    title: buildDocumentTitle(key),
    category: inferCategoryFromKey(key),
    source_label: sourceUri(bucketName, key),
    source_bucket: bucketName,
    source_key: key,
    doc_id: docId,
    object_etag: record.s3.object.eTag?.replaceAll('"', "") || source.eTag || null,
    object_size: Number(record.s3.object.size || 0),
    created_at: now,
  }

  const vectors = await embedChunks({
    chunks,
    index,
    config,
    credentials,
    baseMetadata,
    docId,
  })
  await putVectorBatch({ config, credentials, vectors })

  const vectorKeys = vectors.map((item) => item.key)
  const desiredKeys = new Set(vectorKeys)
  const staleKeys = existingKeys.filter((item) => !desiredKeys.has(item))
  await deleteVectorKeys({ config, credentials, keys: staleKeys })

  await putJsonObject({
    region: config.region,
    bucketName,
    key: manifestKey,
    credentials,
    value: {
      version: MANIFEST_VERSION,
      docId,
      sourceBucketName: bucketName,
      sourceKey: key,
      vectorBucketName: config.vectorBucketName,
      indexName: config.indexName,
      vectorKeys,
      updatedAt: now,
    },
  })

  return {
    action: "ingested",
    key,
    chunkCount: chunks.length,
    replacedVectors: staleKeys.length,
  }
}

async function handleObjectRemoved(record, config, credentials) {
  const bucketName = record.s3.bucket.name
  const key = decodeS3Key(record.s3.object.key)

  if (keyStartsWith(key, config.manifestPrefix)) {
    return {
      action: "ignored",
      reason: "manifest object",
      key,
    }
  }

  if (!keyStartsWith(key, config.sourcePrefix)) {
    return {
      action: "ignored",
      reason: "outside configured prefix",
      key,
    }
  }

  const manifestKey = manifestKeyForDocument(config.manifestPrefix, bucketName, key)
  const manifest = await readManifest({
    region: config.region,
    bucketName,
    key: manifestKey,
    credentials,
  })

  if (!manifest) {
    return {
      action: "ignored",
      reason: "manifest not found",
      key,
    }
  }

  const vectorKeys = Array.isArray(manifest.vectorKeys) ? manifest.vectorKeys : []
  await deleteVectorKeys({ config, credentials, keys: vectorKeys })
  await deleteObject({
    region: config.region,
    bucketName,
    key: manifestKey,
    credentials,
  })

  return {
    action: "deleted",
    key,
    deletedVectors: vectorKeys.length,
  }
}

export async function handler(event) {
  const credentials = credentialsFromEnvironment()
  const records = Array.isArray(event?.Records) ? event.Records : []
  const results = []

  for (const record of records) {
    if (record?.eventSource !== "aws:s3") {
      continue
    }

    const config = loadConfig(record)
    if (!config.region) {
      throw new Error("AWS Region could not be resolved for the S3 event.")
    }

    let result
    if (String(record.eventName || "").startsWith("ObjectRemoved:")) {
      result = await handleObjectRemoved(record, config, credentials)
    } else if (String(record.eventName || "").startsWith("ObjectCreated:")) {
      result = await handleObjectCreated(record, config, credentials)
    } else {
      result = {
        action: "ignored",
        reason: `unsupported event ${record.eventName}`,
      }
    }

    results.push({
      eventName: record.eventName,
      bucketName: record.s3?.bucket?.name || null,
      key: record.s3?.object?.key ? decodeS3Key(record.s3.object.key) : null,
      ...result,
    })
  }

  return {
    ok: true,
    processed: results.length,
    results,
  }
}
