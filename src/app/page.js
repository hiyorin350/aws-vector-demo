"use client";

import { startTransition, useEffect, useMemo, useState } from "react";

const CREATE_DEFAULTS = {
  indexName: "notes-demo",
  dimension: "1024",
  distanceMetric: "cosine",
  nonFilterableMetadataKeys: "source_text",
};

const INGEST_DEFAULTS = {
  indexName: "",
  title: "S3 Vectors memo",
  category: "docs",
  sourceLabel: "manual note",
  text: "Amazon S3 Vectors は、巨大な埋め込み集合を低コストで保持しつつ、サブ秒の類似検索を行いたいケースに向いています。",
};

const SEARCH_DEFAULTS = {
  indexName: "",
  query: "低コストで長期保存に向いたベクトル検索の特徴を知りたい",
  category: "",
  topK: "5",
};

const CHAT_DEFAULTS = {
  indexName: "",
  question: "S3 Vectors を使って RAG チャットを作るときの流れを教えて",
  category: "",
  topK: "4",
};

const CHAT_MODEL_OPTIONS = [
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

const INITIAL_CONNECTION = {
  region: process.env.NEXT_PUBLIC_AWS_REGION || "ap-northeast-1",
  bucketName:
    process.env.NEXT_PUBLIC_AWS_VECTOR_BUCKET_NAME || "demo-vector-bucket",
  chatModelId:
    process.env.NEXT_PUBLIC_AWS_CHAT_MODEL_ID ||
    "us.anthropic.claude-haiku-4-5-20251001-v1:0",
};

function formatDate(value) {
  if (!value) {
    return "unknown";
  }

  const numericValue = Number(value);
  const date = Number.isNaN(numericValue) ? new Date(value) : new Date(numericValue);
  if (Number.isNaN(date.getTime())) {
    return "unknown";
  }

  return new Intl.DateTimeFormat("ja-JP", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function distanceLabel(distance) {
  if (typeof distance !== "number") {
    return "n/a";
  }

  return distance.toFixed(4);
}

function usageLabel(usage) {
  if (!usage?.totalTokens) {
    return "token usage n/a";
  }

  return `${usage.totalTokens} tokens`;
}

async function requestJson(url, init) {
  const response = await fetch(url, {
    cache: "no-store",
    ...init,
  });

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(data?.error || "Request failed.");
  }

  return data;
}

async function fetchStatusPayload(nextConnection) {
  const params = new URLSearchParams();
  if (nextConnection.region) {
    params.set("region", nextConnection.region);
  }
  if (nextConnection.bucketName) {
    params.set("bucketName", nextConnection.bucketName);
  }
  if (nextConnection.chatModelId) {
    params.set("chatModelId", nextConnection.chatModelId);
  }

  return requestJson(`/api/status?${params.toString()}`);
}

export default function HomePage() {
  const [status, setStatus] = useState(null);
  const [connection, setConnection] = useState(INITIAL_CONNECTION);
  const [createForm, setCreateForm] = useState(CREATE_DEFAULTS);
  const [ingestForm, setIngestForm] = useState(INGEST_DEFAULTS);
  const [searchForm, setSearchForm] = useState(SEARCH_DEFAULTS);
  const [chatForm, setChatForm] = useState(CHAT_DEFAULTS);
  const [searchResult, setSearchResult] = useState(null);
  const [chatResult, setChatResult] = useState(null);
  const [chatThread, setChatThread] = useState([]);
  const [notice, setNotice] = useState(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [working, setWorking] = useState({
    refresh: false,
    create: false,
    ingest: false,
    search: false,
    chat: false,
  });

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const statusValue = params.get("googleDrive");
    if (!statusValue) {
      return;
    }

    const message = params.get("message");
    if (statusValue === "connected") {
      setNotice({ type: "success", message: "Google Drive を接続しました。" });
    } else {
      setNotice({
        type: "error",
        message: message || "Google Drive の接続に失敗しました。",
      });
    }

    params.delete("googleDrive");
    params.delete("message");
    const nextQuery = params.toString();
    const nextUrl = `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ""}`;
    window.history.replaceState({}, "", nextUrl);
  }, []);

  async function loadStatus(nextConnection = connection) {
    setLoadingStatus(true);
    setWorking((current) => ({ ...current, refresh: true }));

    try {
      const data = await fetchStatusPayload(nextConnection);
      startTransition(() => {
        setStatus(data);
        setConnection({
          region: data.connection.region || data.defaults.region || "",
          bucketName: data.connection.bucketName || data.defaults.bucketName || "",
          chatModelId: data.connection.chatModelId || data.defaults.chatModelId || "",
        });
      });
    } catch (error) {
      setNotice({ type: "error", message: error.message });
    } finally {
      setLoadingStatus(false);
      setWorking((current) => ({ ...current, refresh: false }));
    }
  }

  useEffect(() => {
    async function bootstrap() {
      setLoadingStatus(true);
      setWorking((current) => ({ ...current, refresh: true }));

      try {
        const data = await fetchStatusPayload(INITIAL_CONNECTION);
        startTransition(() => {
          setStatus(data);
          setConnection({
            region: data.connection.region || data.defaults.region || "",
            bucketName: data.connection.bucketName || data.defaults.bucketName || "",
            chatModelId: data.connection.chatModelId || data.defaults.chatModelId || "",
          });
        });
      } catch (error) {
        setNotice({ type: "error", message: error.message });
      } finally {
        setLoadingStatus(false);
        setWorking((current) => ({ ...current, refresh: false }));
      }
    }

    bootstrap();
  }, []);

  useEffect(() => {
    if (!status) {
      return;
    }

    const firstCompatibleIndex =
      status.indexes?.find((item) => item.titanCompatible)?.indexName || "";

    setCreateForm((current) => ({
      ...current,
      dimension: String(status.defaults.defaultDimension || current.dimension),
    }));

    setIngestForm((current) => {
      const indexName =
        current.indexName && status.indexes?.some((item) => item.indexName === current.indexName)
          ? current.indexName
          : firstCompatibleIndex;
      return { ...current, indexName };
    });

    setSearchForm((current) => {
      const indexName =
        current.indexName && status.indexes?.some((item) => item.indexName === current.indexName)
          ? current.indexName
          : firstCompatibleIndex;
      return { ...current, indexName };
    });

    setChatForm((current) => {
      const indexName =
        current.indexName && status.indexes?.some((item) => item.indexName === current.indexName)
          ? current.indexName
          : firstCompatibleIndex;
      return { ...current, indexName };
    });
  }, [status]);

  const compatibleIndexes = useMemo(
    () => (status?.indexes || []).filter((item) => item.titanCompatible),
    [status]
  );

  const incompatibleIndexes = useMemo(
    () => (status?.indexes || []).filter((item) => !item.titanCompatible),
    [status]
  );

  const canOperate = Boolean(status?.connection?.ready && status?.credentials?.ready);
  const chatModelOptions = status?.defaults?.supportedChatModels || CHAT_MODEL_OPTIONS;
  const selectedChatModel =
    chatModelOptions.find((item) => item.id === connection.chatModelId) ||
    chatModelOptions[0] ||
    null;

  async function handleConnectionSubmit(event) {
    event.preventDefault();
    setNotice(null);
    await loadStatus(connection);
  }

  async function handleCreateIndex(event) {
    event.preventDefault();
    setWorking((current) => ({ ...current, create: true }));
    setNotice(null);

    try {
      const payload = await requestJson("/api/indexes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...connection,
          ...createForm,
        }),
      });

      setNotice({ type: "success", message: payload.message });
      setIngestForm((current) => ({ ...current, indexName: createForm.indexName }));
      setSearchForm((current) => ({ ...current, indexName: createForm.indexName }));
      setChatForm((current) => ({ ...current, indexName: createForm.indexName }));
      await loadStatus(connection);
    } catch (error) {
      setNotice({ type: "error", message: error.message });
    } finally {
      setWorking((current) => ({ ...current, create: false }));
    }
  }

  async function handleIngest(event) {
    event.preventDefault();
    setWorking((current) => ({ ...current, ingest: true }));
    setNotice(null);

    try {
      const payload = await requestJson("/api/ingest", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...connection,
          ...ingestForm,
        }),
      });

      setNotice({ type: "success", message: payload.message });
      await loadStatus(connection);
    } catch (error) {
      setNotice({ type: "error", message: error.message });
    } finally {
      setWorking((current) => ({ ...current, ingest: false }));
    }
  }

  async function handleSearch(event) {
    event.preventDefault();
    setWorking((current) => ({ ...current, search: true }));
    setNotice(null);

    try {
      const payload = await requestJson("/api/search", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...connection,
          ...searchForm,
        }),
      });

      startTransition(() => {
        setSearchResult(payload);
      });
    } catch (error) {
      setNotice({ type: "error", message: error.message });
    } finally {
      setWorking((current) => ({ ...current, search: false }));
    }
  }

  async function handleChat(event) {
    event.preventDefault();

    const question = String(chatForm.question || "").trim();
    if (!question) {
      setNotice({ type: "error", message: "質問を入力してください。" });
      return;
    }

    const history = chatThread.map((item) => ({
      role: item.role,
      text: item.text,
    }));

    setWorking((current) => ({ ...current, chat: true }));
    setNotice(null);

    try {
      const payload = await requestJson("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...connection,
          ...chatForm,
          question,
          messages: history,
        }),
      });

      startTransition(() => {
        setChatResult(payload);
        setChatThread((current) => [
          ...current,
          { role: "user", text: question },
          {
            role: "assistant",
            text: payload.reply,
            meta: {
              modelId: payload.modelId,
              modelInvoked: payload.modelInvoked,
              stopReason: payload.stopReason,
              usage: payload.usage,
              distanceMetric: payload.distanceMetric,
              sources: payload.sources || [],
            },
          },
        ]);
        setChatForm((current) => ({
          ...current,
          question: "",
        }));
      });
    } catch (error) {
      setNotice({ type: "error", message: error.message });
    } finally {
      setWorking((current) => ({ ...current, chat: false }));
    }
  }

  function handleClearChat() {
    startTransition(() => {
      setChatThread([]);
      setChatResult(null);
    });
  }

  function handleConnectGoogleDrive() {
    window.location.assign("/api/google-drive/auth");
  }

  return (
    <main className="pageShell">
      <div className="ambient ambientOne" />
      <div className="ambient ambientTwo" />

      <section className="hero">
        <span className="eyebrow">Next.js + Amazon S3 Vectors + Bedrock</span>
        <h1>aws-vector-demo</h1>
        <p className="heroLead">
          既存の vector bucket を前提に、index 管理、テキスト投入、意味検索に加えて、
          S3 Vectors を根拠に Bedrock が返答する RAG チャットまでを 1 画面で試せる
          デモです。
        </p>

        <div className="heroMetrics">
          <div className="metricCard">
            <span className="metricLabel">Embedding model</span>
            <strong>{status?.defaults?.modelId || "amazon.titan-embed-text-v2:0"}</strong>
            <small className="metricMeta">
              {status?.defaults?.modelRegion || status?.defaults?.region || "ap-northeast-1"}
            </small>
          </div>
          <div className="metricCard">
            <span className="metricLabel">Chat model</span>
            <strong>{selectedChatModel?.label || "Unknown"}</strong>
            <small className="metricMeta">
              {selectedChatModel?.region || status?.defaults?.chatModelRegion || "us-east-1"}
            </small>
          </div>
          <div className="metricCard">
            <span className="metricLabel">Profile</span>
            <strong>{status?.credentials?.profileName || "default"}</strong>
          </div>
          <div className="metricCard">
            <span className="metricLabel">Compatible dimensions</span>
            <strong>
              {status?.defaults?.supportedDimensions?.join(" / ") || "1024 / 512 / 256"}
            </strong>
          </div>
          <div className="metricCard">
            <span className="metricLabel">Google Drive</span>
            <strong>
              {status?.googleDrive?.connected
                ? status.googleDrive.folderId
                  ? "Connected to folder"
                  : "Connected"
                : status?.googleDrive?.configured
                  ? "Not connected"
                  : "OAuth not set"}
            </strong>
          </div>
        </div>
      </section>

      {notice ? (
        <section className={`notice ${notice.type}`}>
          <strong>{notice.type === "success" ? "Success" : "Error"}</strong>
          <span>{notice.message}</span>
        </section>
      ) : null}

      <section className="panel">
        <div className="panelHeader">
          <div>
            <span className="sectionKicker">Connection</span>
            <h2>接続設定</h2>
          </div>
          <div className="actionRow">
            <button
              type="button"
              className="secondaryButton"
              onClick={handleConnectGoogleDrive}
            >
              {status?.googleDrive?.connected ? "Google Drive を再接続" : "Google Drive を接続"}
            </button>
            <button
              type="button"
              className="secondaryButton"
              onClick={() => loadStatus(connection)}
              disabled={working.refresh}
            >
              {working.refresh ? "更新中..." : "再読込"}
            </button>
          </div>
        </div>

        <form className="formGrid compact" onSubmit={handleConnectionSubmit}>
          <label className="field">
            <span>Region</span>
            <input
              value={connection.region}
              onChange={(event) =>
                setConnection((current) => ({ ...current, region: event.target.value }))
              }
              placeholder="ap-northeast-1"
            />
          </label>

          <label className="field">
            <span>Vector bucket</span>
            <input
              value={connection.bucketName}
              onChange={(event) =>
                setConnection((current) => ({ ...current, bucketName: event.target.value }))
              }
              placeholder="your-existing-vector-bucket"
            />
          </label>

          <label className="field">
            <span>Chat model</span>
            <select
              value={connection.chatModelId}
              onChange={(event) =>
                setConnection((current) => ({ ...current, chatModelId: event.target.value }))
              }
            >
              {chatModelOptions.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label} ({item.region})
                </option>
              ))}
            </select>
          </label>

          <div className="field buttonField">
            <span>Action</span>
            <button type="submit" disabled={working.refresh}>
              接続を確認する
            </button>
          </div>
        </form>

        <div className="statusGrid">
          <div className="statusCard">
            <span className="statusLabel">Credentials</span>
            <strong>{status?.credentials?.ready ? "Ready" : "Not ready"}</strong>
            <p className="statusText">
              {status?.credentials?.ready
                ? status.credentials.source
                : status?.credentials?.error || "認証情報がまだ見つかっていません。"}
            </p>
          </div>

          <div className="statusCard">
            <span className="statusLabel">Connection</span>
            <strong>{status?.connection?.ready ? "Configured" : "Incomplete"}</strong>
            <p className="statusText">
              {status?.connection?.ready
                ? `${status.connection.region} / ${status.connection.bucketName}`
                : "Region と bucket 名を入れて接続確認を押してください。"}
            </p>
          </div>

          <div className="statusCard">
            <span className="statusLabel">Chat model</span>
            <strong>{selectedChatModel?.label || "Unknown"}</strong>
            <p className="statusText">
              {connection.chatModelId || status?.defaults?.chatModelId || "未設定"}
            </p>
          </div>

          <div className="statusCard">
            <span className="statusLabel">Indexes</span>
            <strong>{status?.indexes?.length || 0}</strong>
            <p className="statusText">
              {compatibleIndexes.length} 件が Titan 互換、
              {incompatibleIndexes.length} 件が一覧表示のみです。
            </p>
          </div>

          <div className="statusCard">
            <span className="statusLabel">Google Drive</span>
            <strong>
              {status?.googleDrive?.connected
                ? "Connected"
                : status?.googleDrive?.configured
                  ? "Ready to connect"
                  : "Not configured"}
            </strong>
            <p className="statusText">
              {status?.googleDrive?.connected
                ? status.googleDrive.folderId
                  ? `folder ${status.googleDrive.folderId}`
                  : "閲覧権限のある Drive へアクセスできます。"
                : status?.googleDrive?.error ||
                  "OAuth client を設定すると Google Drive を接続できます。"}
            </p>
          </div>
        </div>

        {status?.error ? <p className="inlineError">{status.error}</p> : null}
        {status?.googleDrive?.error && !status?.googleDrive?.connected ? (
          <p className="inlineError">{status.googleDrive.error}</p>
        ) : null}
      </section>

      <section className="panel">
        <div className="panelHeader">
          <div>
            <span className="sectionKicker">Drive</span>
            <h2>Google Drive 接続</h2>
          </div>
        </div>

        <div className="statusGrid">
          <div className="statusCard">
            <span className="statusLabel">OAuth</span>
            <strong>{status?.googleDrive?.configured ? "Configured" : "Missing env"}</strong>
            <p className="statusText">
              {status?.googleDrive?.configured
                ? status.googleDrive.redirectUri
                : "GOOGLE_DRIVE_CLIENT_ID / GOOGLE_DRIVE_CLIENT_SECRET を設定してください。"}
            </p>
          </div>

          <div className="statusCard">
            <span className="statusLabel">Scope</span>
            <strong>drive.readonly</strong>
            <p className="statusText">
              {status?.googleDrive?.scope || "https://www.googleapis.com/auth/drive.readonly"}
            </p>
          </div>

          <div className="statusCard">
            <span className="statusLabel">Token</span>
            <strong>{status?.googleDrive?.connected ? "Stored" : "None"}</strong>
            <p className="statusText">
              {status?.googleDrive?.connected
                ? `updated ${formatDate(status.googleDrive.updatedAt)}`
                : "ローカル開発では refresh token を .local 配下へ保存します。"}
            </p>
          </div>
        </div>

        {status?.googleDrive?.files?.length ? (
          <div className="resultList driveList">
            {status.googleDrive.files.map((item) => (
              <article key={item.id} className="resultCard">
                <div className="cardTopline">
                  <strong>{item.name}</strong>
                  <span className="badge neutral">{item.mimeType || "unknown"}</span>
                </div>
                <p className="resultText">
                  modified {formatDate(item.modifiedTime)}
                  {item.size ? ` / ${Number(item.size).toLocaleString()} bytes` : ""}
                </p>
                <div className="metaRow">
                  <span>{item.id}</span>
                  <span>{item.parents?.[0] || "shared/root"}</span>
                  {item.webViewLink ? (
                    <a href={item.webViewLink} target="_blank" rel="noreferrer">
                      open
                    </a>
                  ) : null}
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="emptyState subtleBox">
            {status?.googleDrive?.connected
              ? "接続済みです。表示対象の recent files がないか、folder filter に一致しません。"
              : "接続すると、閲覧できる recent files をここに表示します。"}
          </div>
        )}
      </section>

      <section className="panel">
        <div className="panelHeader">
          <div>
            <span className="sectionKicker">Indexes</span>
            <h2>index 一覧と作成</h2>
          </div>
        </div>

        {loadingStatus ? (
          <div className="emptyState">index 情報を読み込んでいます...</div>
        ) : status?.indexes?.length ? (
          <div className="indexGrid">
            {status.indexes.map((item) => (
              <article key={item.indexArn || item.indexName} className="indexCard">
                <div className="cardTopline">
                  <h3>{item.indexName}</h3>
                  <span className={`badge ${item.titanCompatible ? "ok" : "warn"}`}>
                    {item.titanCompatible ? "Titan 互換" : "一覧表示のみ"}
                  </span>
                </div>
                <dl className="detailList">
                  <div>
                    <dt>dimension</dt>
                    <dd>{item.dimension ?? "unknown"}</dd>
                  </div>
                  <div>
                    <dt>metric</dt>
                    <dd>{item.distanceMetric ?? "unknown"}</dd>
                  </div>
                  <div>
                    <dt>created</dt>
                    <dd>{formatDate(item.creationTime)}</dd>
                  </div>
                  <div>
                    <dt>metadata</dt>
                    <dd>
                      {item.metadataConfiguration?.nonFilterableMetadataKeys?.join(", ") ||
                        "none"}
                    </dd>
                  </div>
                </dl>
                {item.detailError ? <p className="inlineError">{item.detailError}</p> : null}
              </article>
            ))}
          </div>
        ) : (
          <div className="emptyState">
            まだ index がありません。下のフォームから作成できます。
          </div>
        )}

        <form className="formGrid" onSubmit={handleCreateIndex}>
          <label className="field">
            <span>Index name</span>
            <input
              value={createForm.indexName}
              onChange={(event) =>
                setCreateForm((current) => ({ ...current, indexName: event.target.value }))
              }
              placeholder="notes-demo"
            />
          </label>

          <label className="field">
            <span>Dimension</span>
            <select
              value={createForm.dimension}
              onChange={(event) =>
                setCreateForm((current) => ({ ...current, dimension: event.target.value }))
              }
            >
              {(status?.defaults?.supportedDimensions || [1024, 512, 256]).map((dimension) => (
                <option key={dimension} value={dimension}>
                  {dimension}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span>Distance metric</span>
            <select
              value={createForm.distanceMetric}
              onChange={(event) =>
                setCreateForm((current) => ({
                  ...current,
                  distanceMetric: event.target.value,
                }))
              }
            >
              <option value="cosine">cosine</option>
              <option value="euclidean">euclidean</option>
            </select>
          </label>

          <label className="field fieldSpan">
            <span>Non-filterable metadata keys</span>
            <input
              value={createForm.nonFilterableMetadataKeys}
              onChange={(event) =>
                setCreateForm((current) => ({
                  ...current,
                  nonFilterableMetadataKeys: event.target.value,
                }))
              }
              placeholder="source_text"
            />
          </label>

          <div className="field buttonField">
            <span>Action</span>
            <button type="submit" disabled={!canOperate || working.create}>
              {working.create ? "作成中..." : "index を作成"}
            </button>
          </div>
        </form>
      </section>

      <section className="workbench">
        <article className="panel">
          <div className="panelHeader">
            <div>
              <span className="sectionKicker">Ingest</span>
              <h2>テキスト投入</h2>
            </div>
          </div>

          <form className="formGrid" onSubmit={handleIngest}>
            <label className="field">
              <span>Index</span>
              <select
                value={ingestForm.indexName}
                onChange={(event) =>
                  setIngestForm((current) => ({ ...current, indexName: event.target.value }))
                }
              >
                <option value="">選択してください</option>
                {compatibleIndexes.map((item) => (
                  <option key={item.indexName} value={item.indexName}>
                    {item.indexName} ({item.dimension})
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              <span>Title</span>
              <input
                value={ingestForm.title}
                onChange={(event) =>
                  setIngestForm((current) => ({ ...current, title: event.target.value }))
                }
              />
            </label>

            <label className="field">
              <span>Category</span>
              <input
                value={ingestForm.category}
                onChange={(event) =>
                  setIngestForm((current) => ({ ...current, category: event.target.value }))
                }
                placeholder="docs"
              />
            </label>

            <label className="field">
              <span>Source label</span>
              <input
                value={ingestForm.sourceLabel}
                onChange={(event) =>
                  setIngestForm((current) => ({
                    ...current,
                    sourceLabel: event.target.value,
                  }))
                }
                placeholder="manual note"
              />
            </label>

            <label className="field fieldSpan">
              <span>Text</span>
              <textarea
                rows={7}
                value={ingestForm.text}
                onChange={(event) =>
                  setIngestForm((current) => ({ ...current, text: event.target.value }))
                }
              />
            </label>

            <div className="field buttonField">
              <span>Action</span>
              <button
                type="submit"
                disabled={!canOperate || working.ingest || !compatibleIndexes.length}
              >
                {working.ingest ? "投入中..." : "embedding して保存"}
              </button>
            </div>
          </form>
        </article>

        <article className="panel">
          <div className="panelHeader">
            <div>
              <span className="sectionKicker">Search</span>
              <h2>意味検索</h2>
            </div>
          </div>

          <form className="formGrid" onSubmit={handleSearch}>
            <label className="field">
              <span>Index</span>
              <select
                value={searchForm.indexName}
                onChange={(event) =>
                  setSearchForm((current) => ({ ...current, indexName: event.target.value }))
                }
              >
                <option value="">選択してください</option>
                {compatibleIndexes.map((item) => (
                  <option key={item.indexName} value={item.indexName}>
                    {item.indexName} ({item.dimension})
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              <span>Top K</span>
              <input
                type="number"
                min="1"
                max="20"
                value={searchForm.topK}
                onChange={(event) =>
                  setSearchForm((current) => ({ ...current, topK: event.target.value }))
                }
              />
            </label>

            <label className="field">
              <span>Category filter</span>
              <input
                value={searchForm.category}
                onChange={(event) =>
                  setSearchForm((current) => ({ ...current, category: event.target.value }))
                }
                placeholder="未入力ならフィルタなし"
              />
            </label>

            <label className="field fieldSpan">
              <span>Query</span>
              <textarea
                rows={4}
                value={searchForm.query}
                onChange={(event) =>
                  setSearchForm((current) => ({ ...current, query: event.target.value }))
                }
              />
            </label>

            <div className="field buttonField">
              <span>Action</span>
              <button
                type="submit"
                disabled={!canOperate || working.search || !compatibleIndexes.length}
              >
                {working.search ? "検索中..." : "意味検索する"}
              </button>
            </div>
          </form>

          {searchResult ? (
            <div className="searchResults">
              <div className="resultMeta">
                <span>distance metric: {searchResult.distanceMetric}</span>
                <span>{searchResult.vectors?.length || 0} results</span>
              </div>

              {searchResult.vectors?.length ? (
                <div className="resultList">
                  {searchResult.vectors.map((item) => (
                    <article key={item.key} className="resultCard">
                      <div className="cardTopline">
                        <strong>{item.metadata?.title || item.key}</strong>
                        <span className="badge neutral">
                          distance {distanceLabel(item.distance)}
                        </span>
                      </div>
                      <p className="resultText">
                        {item.metadata?.source_text || "source_text がありません"}
                      </p>
                      <div className="metaRow">
                        <span>{item.metadata?.category || "uncategorized"}</span>
                        <span>{item.metadata?.source_label || "n/a"}</span>
                        <span>{item.metadata?.created_at || "n/a"}</span>
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <div className="emptyState">一致するベクトルがありません。</div>
              )}
            </div>
          ) : (
            <div className="emptyState subtleBox">
              ここに検索結果が出ます。`source_text` を non-filterable metadata にしておくと、
              本文も見やすいです。
            </div>
          )}
        </article>
      </section>

      <section className="panel">
        <div className="panelHeader">
          <div>
            <span className="sectionKicker">Chat</span>
            <h2>RAG チャット</h2>
          </div>
          <button
            type="button"
            className="secondaryButton"
            onClick={handleClearChat}
            disabled={!chatThread.length && !chatResult}
          >
            会話をクリア
          </button>
        </div>

        <div className="chatLayout">
          <form className="formGrid" onSubmit={handleChat}>
            <label className="field">
              <span>Index</span>
              <select
                value={chatForm.indexName}
                onChange={(event) =>
                  setChatForm((current) => ({ ...current, indexName: event.target.value }))
                }
              >
                <option value="">選択してください</option>
                {compatibleIndexes.map((item) => (
                  <option key={item.indexName} value={item.indexName}>
                    {item.indexName} ({item.dimension})
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              <span>Top K</span>
              <input
                type="number"
                min="1"
                max="8"
                value={chatForm.topK}
                onChange={(event) =>
                  setChatForm((current) => ({ ...current, topK: event.target.value }))
                }
              />
            </label>

            <label className="field">
              <span>Category filter</span>
              <input
                value={chatForm.category}
                onChange={(event) =>
                  setChatForm((current) => ({ ...current, category: event.target.value }))
                }
                placeholder="未入力ならフィルタなし"
              />
            </label>

            <label className="field fieldSpan">
              <span>Question</span>
              <textarea
                rows={6}
                value={chatForm.question}
                onChange={(event) =>
                  setChatForm((current) => ({ ...current, question: event.target.value }))
                }
                placeholder="S3 Vectors の文脈をもとに答えてほしい質問を書く"
              />
            </label>

            <div className="field fieldSpan">
              <div className="emptyState subtleBox">
                S3 Vectors の上位検索結果だけを根拠にして Bedrock が返答します。関連する
                テキストがない場合は、不足していると明示するようにしています。接続設定の
                Chat model から Haiku / Sonnet / Opus を切り替えられます。
              </div>
            </div>

            <div className="field buttonField">
              <span>Action</span>
              <button
                type="submit"
                disabled={!canOperate || working.chat || !compatibleIndexes.length}
              >
                {working.chat ? "回答生成中..." : "チャットする"}
              </button>
            </div>
          </form>

          <div className="chatPane">
            {chatThread.length ? (
              <div className="chatTranscript">
                {chatThread.map((item, index) => (
                  <article key={`${item.role}-${index}`} className={`chatBubble ${item.role}`}>
                    <span className="bubbleRole">
                      {item.role === "assistant" ? "Assistant" : "You"}
                    </span>
                    <p className="bubbleText">{item.text}</p>
                    {item.meta ? (
                      <div className="bubbleMeta">
                        <span>{item.meta.modelInvoked ? item.meta.modelId : "local fallback"}</span>
                        <span>{usageLabel(item.meta.usage)}</span>
                        <span>{item.meta.sources?.length || 0} sources</span>
                        {item.meta.stopReason ? <span>{item.meta.stopReason}</span> : null}
                      </div>
                    ) : null}
                  </article>
                ))}
              </div>
            ) : (
              <div className="emptyState subtleBox">
                ここにチャット履歴が出ます。まずは index を選んで質問を送ると、検索結果を根拠
                にした回答が返ります。
              </div>
            )}

            {chatResult?.sources?.length ? (
              <div className="sourceStack">
                <div className="resultMeta">
                  <span>latest sources</span>
                  <span>{chatResult.distanceMetric || "distance"} / {chatResult.sources.length} hits</span>
                </div>

                {chatResult.sources.map((item) => (
                  <article key={item.id} className="sourceCard">
                    <div className="cardTopline">
                      <strong>
                        {item.id} {item.title}
                      </strong>
                      <span className="badge neutral">
                        distance {distanceLabel(item.distance)}
                      </span>
                    </div>
                    <p className="sourceExcerpt">{item.excerpt || "source_text がありません"}</p>
                    <div className="metaRow">
                      <span>{item.category}</span>
                      <span>{item.sourceLabel}</span>
                      <span>{item.key}</span>
                    </div>
                  </article>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      </section>
    </main>
  );
}
