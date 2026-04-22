import { CHAT_MODEL_ID, TITAN_MODEL_ID } from "./demo-config";
import { signedJsonRequest } from "./aws-http";

function bedrockInvokeUrl(region, modelId) {
  return `https://bedrock-runtime.${region}.amazonaws.com/model/${modelId}/invoke`;
}

function bedrockConverseUrl(region, modelId) {
  return `https://bedrock-runtime.${region}.amazonaws.com/model/${modelId}/converse`;
}

function toTextBlock(value) {
  if (!value) {
    return null;
  }

  if (typeof value === "string") {
    const text = value.trim();
    return text ? { text } : null;
  }

  if (typeof value.text === "string") {
    const text = value.text.trim();
    return text ? { text } : null;
  }

  return null;
}

function normalizeConverseMessage(message) {
  if (!message) {
    return null;
  }

  const role = message.role === "assistant" ? "assistant" : "user";
  const content = Array.isArray(message.content)
    ? message.content.map(toTextBlock).filter(Boolean)
    : [toTextBlock(message.text || message.content)].filter(Boolean);

  if (!content.length) {
    return null;
  }

  return { role, content };
}

export function extractBedrockText(content = []) {
  return content
    .map((item) => (typeof item?.text === "string" ? item.text.trim() : ""))
    .filter(Boolean)
    .join("\n\n")
    .trim();
}

export async function createTextEmbedding({
  text,
  region,
  dimension,
  credentials,
  modelId = TITAN_MODEL_ID,
  normalize = true,
}) {
  const response = await signedJsonRequest({
    url: bedrockInvokeUrl(region, modelId),
    service: "bedrock",
    region,
    credentials,
    body: {
      inputText: text,
      dimensions: Number(dimension),
      normalize,
      embeddingTypes: ["float"],
    },
  });

  const embedding = response.embedding || response.embeddingsByType?.float;
  if (!Array.isArray(embedding)) {
    throw new Error("Amazon Bedrock returned an unexpected embedding payload.");
  }

  return embedding;
}

export async function converse({
  messages,
  region,
  credentials,
  modelId = CHAT_MODEL_ID,
  system = [],
  inferenceConfig,
}) {
  const normalizedMessages = Array.isArray(messages)
    ? messages.map(normalizeConverseMessage).filter(Boolean)
    : [];
  const normalizedSystem = Array.isArray(system)
    ? system.map(toTextBlock).filter(Boolean)
    : [];

  if (!normalizedMessages.length) {
    throw new Error("At least one message is required for Bedrock Converse.");
  }

  const body = {
    messages: normalizedMessages,
  };

  if (normalizedSystem.length) {
    body.system = normalizedSystem;
  }

  if (inferenceConfig) {
    body.inferenceConfig = inferenceConfig;
  }

  const response = await signedJsonRequest({
    url: bedrockConverseUrl(region, modelId),
    service: "bedrock",
    region,
    credentials,
    body,
  });

  return {
    ...response,
    text: extractBedrockText(response.output?.message?.content),
  };
}
