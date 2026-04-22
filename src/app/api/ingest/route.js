import { resolveAwsCredentials } from "@/lib/aws-credentials";
import {
  assertConnectionContext,
  isTitanCompatibleDimension,
  resolveRequestContext,
} from "@/lib/demo-config";
import { createTextEmbedding } from "@/lib/bedrock";
import { getIndex, putVectors } from "@/lib/s3vectors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function slugify(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

export async function POST(request) {
  try {
    const body = await request.json();
    const context = await resolveRequestContext(body);
    assertConnectionContext(context);

    const indexName = String(body.indexName || "").trim();
    const text = String(body.text || "").trim();
    const title = String(body.title || "").trim();
    const category = String(body.category || "").trim();
    const sourceLabel = String(body.sourceLabel || "").trim();

    if (!indexName || !text) {
      return Response.json({ error: "indexName and text are required." }, { status: 400 });
    }

    const credentials = await resolveAwsCredentials();
    const detail = await getIndex({
      region: context.region,
      bucketName: context.bucketName,
      indexName,
      credentials,
    });

    const index = detail.index;
    if (!index) {
      return Response.json({ error: "Index detail could not be loaded." }, { status: 404 });
    }

    if (!isTitanCompatibleDimension(index.dimension)) {
      return Response.json(
        {
          error:
            "This demo only supports text ingestion for Titan-compatible indexes (256 / 512 / 1024 dimensions).",
        },
        { status: 400 }
      );
    }

    const embedding = await createTextEmbedding({
      text,
      region: context.modelRegion,
      dimension: index.dimension,
      credentials,
      modelId: context.modelId,
      normalize: true,
    });

    const vectorKey =
      slugify(title || text.slice(0, 48)) || `vector-${Date.now().toString(36)}`;
    const metadata = {
      title: title || "untitled",
      category: category || "uncategorized",
      source_label: sourceLabel || "manual demo input",
      source_text: text,
      created_at: new Date().toISOString(),
      char_count: text.length,
    };

    await putVectors({
      region: context.region,
      bucketName: context.bucketName,
      indexName,
      credentials,
      vectors: [
        {
          key: `${vectorKey}-${Date.now().toString(36)}`,
          data: {
            float32: embedding,
          },
          metadata,
        },
      ],
    });

    return Response.json({
      ok: true,
      message: `Inserted one vector into "${indexName}".`,
      dimension: index.dimension,
      title: metadata.title,
      category: metadata.category,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}
