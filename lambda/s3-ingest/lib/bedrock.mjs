import { signedJsonRequest } from "./aws-http.mjs"

function bedrockInvokeUrl(region, modelId) {
  return `https://bedrock-runtime.${region}.amazonaws.com/model/${modelId}/invoke`
}

export async function createTextEmbedding({
  text,
  region,
  dimension,
  credentials,
  modelId = "amazon.titan-embed-text-v2:0",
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
  })

  const embedding = response.embedding || response.embeddingsByType?.float
  if (!Array.isArray(embedding)) {
    throw new Error("Amazon Bedrock returned an unexpected embedding payload.")
  }

  return embedding
}
