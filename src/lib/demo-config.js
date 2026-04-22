import { resolveDefaultAwsRegion } from "./aws-credentials";

export const TITAN_MODEL_ID =
  process.env.AWS_BEDROCK_EMBED_MODEL_ID || "amazon.titan-embed-text-v2:0";
export const CHAT_MODEL_ID =
  process.env.AWS_BEDROCK_CHAT_MODEL_ID || "us.anthropic.claude-haiku-4-5-20251001-v1:0";

export const TITAN_DIMENSIONS = [1024, 512, 256];

const configuredDimension = Number(process.env.AWS_VECTOR_DEFAULT_DIMENSION || 1024);

export function isTitanCompatibleDimension(value) {
  return TITAN_DIMENSIONS.includes(Number(value));
}

export async function resolveRequestContext(input = {}) {
  const defaultRegion = (await resolveDefaultAwsRegion()) || "";
  const defaultBucketName =
    process.env.AWS_VECTOR_BUCKET_NAME?.trim() ||
    process.env.S3_VECTOR_BUCKET_NAME?.trim() ||
    "";
  const defaultEmbedRegion =
    process.env.AWS_BEDROCK_EMBED_REGION?.trim() || defaultRegion;
  const defaultChatRegion =
    process.env.AWS_BEDROCK_CHAT_REGION?.trim() || defaultRegion;

  const region = String(input.region || defaultRegion || "").trim();
  const bucketName = String(input.bucketName || defaultBucketName || "").trim();

  return {
    region,
    bucketName,
    defaultRegion,
    defaultBucketName,
    profileName: process.env.AWS_PROFILE || "default",
    modelId: TITAN_MODEL_ID,
    modelRegion: defaultEmbedRegion,
    chatModelId: CHAT_MODEL_ID,
    chatModelRegion: defaultChatRegion,
    defaultDimension: isTitanCompatibleDimension(configuredDimension)
      ? configuredDimension
      : 1024,
    supportedDimensions: TITAN_DIMENSIONS,
  };
}

export function connectionMissingFields(context) {
  const missing = [];
  if (!context.region) {
    missing.push("region");
  }
  if (!context.bucketName) {
    missing.push("bucketName");
  }
  return missing;
}

export function assertConnectionContext(context) {
  const missing = connectionMissingFields(context);
  if (missing.length > 0) {
    throw new Error(`Missing required connection values: ${missing.join(", ")}`);
  }
}
