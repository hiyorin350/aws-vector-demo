import { signedJsonRequest } from "./aws-http.mjs"

function s3VectorsUrl(region, operation) {
  return `https://s3vectors.${region}.api.aws/${operation}`
}

export async function getIndex({ region, bucketName, indexName, credentials }) {
  return signedJsonRequest({
    url: s3VectorsUrl(region, "GetIndex"),
    service: "s3vectors",
    region,
    credentials,
    body: {
      vectorBucketName: bucketName,
      indexName,
    },
  })
}

export async function putVectors({
  region,
  bucketName,
  indexName,
  vectors,
  credentials,
}) {
  return signedJsonRequest({
    url: s3VectorsUrl(region, "PutVectors"),
    service: "s3vectors",
    region,
    credentials,
    body: {
      vectorBucketName: bucketName,
      indexName,
      vectors,
    },
  })
}

export async function deleteVectors({
  region,
  bucketName,
  indexName,
  keys,
  credentials,
}) {
  return signedJsonRequest({
    url: s3VectorsUrl(region, "DeleteVectors"),
    service: "s3vectors",
    region,
    credentials,
    body: {
      vectorBucketName: bucketName,
      indexName,
      keys,
    },
  })
}
