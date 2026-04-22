import { isTitanCompatibleDimension } from "./demo-config";
import { signedJsonRequest } from "./aws-http";

function s3VectorsUrl(region, operation) {
  return `https://s3vectors.${region}.api.aws/${operation}`;
}

export async function listIndexes({ region, bucketName, credentials }) {
  return signedJsonRequest({
    url: s3VectorsUrl(region, "ListIndexes"),
    service: "s3vectors",
    region,
    credentials,
    body: {
      vectorBucketName: bucketName,
      maxResults: 500,
    },
  });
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
  });
}

export async function createIndex({
  region,
  bucketName,
  indexName,
  dimension,
  distanceMetric,
  nonFilterableMetadataKeys,
  credentials,
}) {
  const body = {
    vectorBucketName: bucketName,
    indexName,
    dataType: "float32",
    dimension: Number(dimension),
    distanceMetric,
  };

  if (nonFilterableMetadataKeys?.length) {
    body.metadataConfiguration = {
      nonFilterableMetadataKeys,
    };
  }

  return signedJsonRequest({
    url: s3VectorsUrl(region, "CreateIndex"),
    service: "s3vectors",
    region,
    credentials,
    body,
  });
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
  });
}

export async function queryVectors({
  region,
  bucketName,
  indexName,
  queryVector,
  topK,
  filter,
  credentials,
}) {
  const body = {
    vectorBucketName: bucketName,
    indexName,
    topK,
    queryVector: {
      float32: queryVector,
    },
    returnDistance: true,
    returnMetadata: true,
  };

  if (filter) {
    body.filter = filter;
  }

  return signedJsonRequest({
    url: s3VectorsUrl(region, "QueryVectors"),
    service: "s3vectors",
    region,
    credentials,
    body,
  });
}

export async function listIndexesDetailed({ region, bucketName, credentials }) {
  const summary = await listIndexes({ region, bucketName, credentials });
  const indexes = summary.indexes || [];

  const detailedIndexes = await Promise.all(
    indexes.map(async (item) => {
      try {
        const response = await getIndex({
          region,
          bucketName,
          indexName: item.indexName,
          credentials,
        });

        const index = response.index || {};
        return {
          ...item,
          ...index,
          titanCompatible: isTitanCompatibleDimension(index.dimension),
        };
      } catch (error) {
        return {
          ...item,
          titanCompatible: false,
          detailError: error.message,
        };
      }
    })
  );

  return detailedIndexes.sort((left, right) => (right.creationTime || 0) - (left.creationTime || 0));
}
