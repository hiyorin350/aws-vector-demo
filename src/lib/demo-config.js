import { resolveDefaultAwsRegion } from "./aws-credentials";

export const CHAT_MODEL_OPTIONS = [
  {
    id: "us.anthropic.claude-haiku-4-5-20251001-v1:0",
    label: "Claude Haiku 4.5",
    region: "us-east-1",
  },
  {
    id: "us.anthropic.claude-sonnet-4-6",
    label: "Claude Sonnet 4.6",
    region: "us-east-1",
  },
  {
    id: "us.anthropic.claude-opus-4-6-v1",
    label: "Claude Opus 4.6",
    region: "us-east-1",
  },
];

function findChatModelOption(modelId) {
  return CHAT_MODEL_OPTIONS.find((item) => item.id === modelId) || null;
}

export const TITAN_MODEL_ID =
  process.env.AWS_BEDROCK_EMBED_MODEL_ID || "amazon.titan-embed-text-v2:0";
const configuredChatModelId =
  process.env.AWS_BEDROCK_CHAT_MODEL_ID || "us.anthropic.claude-haiku-4-5-20251001-v1:0";
const configuredChatModel = findChatModelOption(configuredChatModelId);
export const CHAT_MODEL_ID = configuredChatModel?.id || configuredChatModelId;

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
  const requestedChatModelId = String(input.chatModelId || CHAT_MODEL_ID || "").trim();
  const selectedChatModel =
    findChatModelOption(requestedChatModelId) || configuredChatModel || null;

  const region = String(input.region || defaultRegion || "").trim();
  const bucketName = String(input.bucketName || defaultBucketName || "").trim();
  const chatModelId = selectedChatModel?.id || CHAT_MODEL_ID;
  const chatModelRegion = selectedChatModel?.region || defaultChatRegion;

  return {
    region,
    bucketName,
    defaultRegion,
    defaultBucketName,
    profileName: process.env.AWS_PROFILE || "default",
    modelId: TITAN_MODEL_ID,
    modelRegion: defaultEmbedRegion,
    chatModelId,
    chatModelRegion,
    supportedChatModels: CHAT_MODEL_OPTIONS,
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
