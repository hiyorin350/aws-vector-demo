import { resolveAwsCredentials } from "@/lib/aws-credentials";
import {
  assertConnectionContext,
  isTitanCompatibleDimension,
  resolveRequestContext,
} from "@/lib/demo-config";
import { converse, createTextEmbedding } from "@/lib/bedrock";
import { buildAnswerRulesText, CHAT_SYSTEM_PROMPT } from "@/lib/chat-policy";
import { getIndex, queryVectors } from "@/lib/s3vectors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function distanceLabel(distance) {
  return typeof distance === "number" ? distance.toFixed(4) : "n/a";
}

function normalizeHistory(messages) {
  if (!Array.isArray(messages)) {
    return [];
  }

  return messages
    .slice(-8)
    .map((item) => {
      const role = item?.role === "assistant" ? "assistant" : "user";
      const text = String(item?.text || "").trim();
      return text ? { role, text } : null;
    })
    .filter(Boolean);
}

function trimContextText(value, maxLength = 1600) {
  const text = String(value || "").trim();
  if (!text) {
    return "";
  }

  if (text.length <= maxLength) {
    return text;
  }

  return `${text.slice(0, maxLength)}...`;
}

function buildContextEntries(vectors) {
  return (vectors || []).map((item, index) => ({
    id: `[${index + 1}]`,
    key: item.key,
    title: item.metadata?.title || item.key,
    category: item.metadata?.category || "uncategorized",
    sourceLabel: item.metadata?.source_label || "n/a",
    distance: item.distance,
    excerpt: trimContextText(item.metadata?.source_text || ""),
  }));
}

function buildHistoryText(history) {
  if (!history.length) {
    return "なし";
  }

  return history
    .map((item) => `${item.role === "assistant" ? "Assistant" : "User"}: ${item.text}`)
    .join("\n");
}

function buildContextPrompt({ question, history, contextEntries }) {
  const contextText = contextEntries
    .map(
      (item) =>
        `${item.id}\ntitle: ${item.title}\ncategory: ${item.category}\nsource_label: ${item.sourceLabel}\ndistance: ${distanceLabel(item.distance)}\ntext:\n${item.excerpt || "(source_text is empty)"}`
    )
    .join("\n\n---\n\n");

  return `会話履歴:
${buildHistoryText(history)}

参照コンテキスト:
${contextText}

現在の質問:
${question}

回答ルール:
${buildAnswerRulesText()}`;
}

export async function POST(request) {
  try {
    const body = await request.json();
    const context = await resolveRequestContext(body);
    assertConnectionContext(context);

    const indexName = String(body.indexName || "").trim();
    const question = String(body.question || "").trim();
    const category = String(body.category || "").trim();
    const topK = Math.max(1, Math.min(8, Number(body.topK || 4)));
    const history = normalizeHistory(body.messages);

    if (!indexName || !question) {
      return Response.json({ error: "indexName and question are required." }, { status: 400 });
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
            "This demo only supports chat retrieval on Titan-compatible indexes (256 / 512 / 1024 dimensions).",
        },
        { status: 400 }
      );
    }

    const embedding = await createTextEmbedding({
      text: question,
      region: context.modelRegion,
      dimension: index.dimension,
      credentials,
      modelId: context.modelId,
      normalize: true,
    });

    const retrieval = await queryVectors({
      region: context.region,
      bucketName: context.bucketName,
      indexName,
      queryVector: embedding,
      topK,
      filter: category ? { category: { $eq: category } } : undefined,
      credentials,
    });

    const contextEntries = buildContextEntries(retrieval.vectors || []);
    if (!contextEntries.length) {
      return Response.json({
        ok: true,
        reply:
          "関連する情報が S3 Vectors から見つからなかったため、根拠付きで回答できませんでした。検索条件を広げるか、関連テキストを投入してください。",
        modelId: context.chatModelId,
        modelInvoked: false,
        distanceMetric: retrieval.distanceMetric,
        sources: [],
      });
    }

    const response = await converse({
      region: context.chatModelRegion,
      credentials,
      modelId: context.chatModelId,
      system: CHAT_SYSTEM_PROMPT,
      inferenceConfig: {
        maxTokens: 800,
        temperature: 0.1,
      },
      messages: [
        {
          role: "user",
          text: buildContextPrompt({
            question,
            history,
            contextEntries,
          }),
        },
      ],
    });

    return Response.json({
      ok: true,
      reply: response.text || "Bedrock did not return any assistant text.",
      modelId: context.chatModelId,
      modelInvoked: true,
      stopReason: response.stopReason || null,
      usage: response.usage || null,
      distanceMetric: retrieval.distanceMetric,
      sources: contextEntries,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}
