import { resolveAwsCredentials } from "@/lib/aws-credentials";
import {
  assertConnectionContext,
  isTitanCompatibleDimension,
  resolveRequestContext,
} from "@/lib/demo-config";
import { createTextEmbedding } from "@/lib/bedrock";
import { getIndex, queryVectors } from "@/lib/s3vectors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request) {
  try {
    const body = await request.json();
    const context = await resolveRequestContext(body);
    assertConnectionContext(context);

    const indexName = String(body.indexName || "").trim();
    const query = String(body.query || "").trim();
    const category = String(body.category || "").trim();
    const topK = Math.max(1, Math.min(20, Number(body.topK || 5)));

    if (!indexName || !query) {
      return Response.json({ error: "indexName and query are required." }, { status: 400 });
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
            "This demo only supports text search for Titan-compatible indexes (256 / 512 / 1024 dimensions).",
        },
        { status: 400 }
      );
    }

    const embedding = await createTextEmbedding({
      text: query,
      region: context.modelRegion,
      dimension: index.dimension,
      credentials,
      modelId: context.modelId,
      normalize: true,
    });

    const response = await queryVectors({
      region: context.region,
      bucketName: context.bucketName,
      indexName,
      queryVector: embedding,
      topK,
      filter: category ? { category: { $eq: category } } : undefined,
      credentials,
    });

    return Response.json({
      ok: true,
      distanceMetric: response.distanceMetric,
      vectors: response.vectors || [],
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}
