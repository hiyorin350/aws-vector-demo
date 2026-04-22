import { resolveAwsCredentials } from "@/lib/aws-credentials";
import { assertConnectionContext, resolveRequestContext } from "@/lib/demo-config";
import { createIndex, getIndex } from "@/lib/s3vectors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function parseMetadataKeys(value) {
  return String(value || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

export async function POST(request) {
  try {
    const body = await request.json();
    const context = await resolveRequestContext(body);
    assertConnectionContext(context);

    const indexName = String(body.indexName || "").trim();
    const dimension = Number(body.dimension);
    const distanceMetric = String(body.distanceMetric || "").trim();
    const nonFilterableMetadataKeys = parseMetadataKeys(body.nonFilterableMetadataKeys);

    if (!indexName) {
      return Response.json({ error: "indexName is required." }, { status: 400 });
    }

    if (!Number.isFinite(dimension) || dimension < 1 || dimension > 4096) {
      return Response.json({ error: "dimension must be between 1 and 4096." }, { status: 400 });
    }

    if (!["cosine", "euclidean"].includes(distanceMetric)) {
      return Response.json({ error: "distanceMetric must be cosine or euclidean." }, { status: 400 });
    }

    const credentials = await resolveAwsCredentials();
    await createIndex({
      region: context.region,
      bucketName: context.bucketName,
      indexName,
      dimension,
      distanceMetric,
      nonFilterableMetadataKeys,
      credentials,
    });

    const detail = await getIndex({
      region: context.region,
      bucketName: context.bucketName,
      indexName,
      credentials,
    });

    return Response.json({
      ok: true,
      message: `Index "${indexName}" was created.`,
      index: detail.index,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}
