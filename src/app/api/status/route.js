import { describeCredentialSource, resolveAwsCredentials } from "@/lib/aws-credentials";
import { connectionMissingFields, resolveRequestContext } from "@/lib/demo-config";
import { describeGoogleDriveConnection } from "@/lib/google-drive";
import { listIndexesDetailed } from "@/lib/s3vectors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const context = await resolveRequestContext({
    region: searchParams.get("region") || "",
    bucketName: searchParams.get("bucketName") || "",
    chatModelId: searchParams.get("chatModelId") || "",
  });

  const credentials = await describeCredentialSource();
  const missing = connectionMissingFields(context);

  let indexes = [];
  let error = null;
  const googleDrive = await describeGoogleDriveConnection({
    requestUrl: request.url,
    includeFiles: true,
  });

  if (missing.length === 0 && credentials.ready) {
    try {
      const resolvedCredentials = await resolveAwsCredentials();
      indexes = await listIndexesDetailed({
        region: context.region,
        bucketName: context.bucketName,
        credentials: resolvedCredentials,
      });
    } catch (caughtError) {
      error = caughtError.message;
    }
  } else if (!credentials.ready) {
    error = credentials.error || null;
  }

  return Response.json({
    defaults: {
      region: context.defaultRegion,
      bucketName: context.defaultBucketName,
      modelId: context.modelId,
      modelRegion: context.modelRegion,
      chatModelId: context.chatModelId,
      chatModelRegion: context.chatModelRegion,
      supportedChatModels: context.supportedChatModels,
      defaultDimension: context.defaultDimension,
      supportedDimensions: context.supportedDimensions,
      profileName: context.profileName,
    },
    credentials,
    connection: {
      region: context.region,
      bucketName: context.bucketName,
      chatModelId: context.chatModelId,
      chatModelRegion: context.chatModelRegion,
      ready: missing.length === 0,
      missing,
    },
    googleDrive,
    indexes,
    error,
  });
}
