import { randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const GOOGLE_DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.readonly";
const GOOGLE_OAUTH_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_OAUTH_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_DRIVE_FILES_URL = "https://www.googleapis.com/drive/v3/files";
const DEFAULT_TOKEN_PATH = path.join(process.cwd(), ".local", "google-drive-oauth.json");

function trimOrEmpty(value) {
  return String(value || "").trim();
}

function resolveRedirectUri(requestUrl) {
  const derived = new URL("/api/google-drive/callback", requestUrl).toString();
  if (process.env.NODE_ENV !== "production") {
    return derived;
  }

  const configured = trimOrEmpty(process.env.GOOGLE_DRIVE_REDIRECT_URI);
  if (configured) {
    return configured;
  }

  return derived;
}

function resolveTokenPath() {
  return trimOrEmpty(process.env.GOOGLE_DRIVE_TOKEN_PATH) || DEFAULT_TOKEN_PATH;
}

export function resolveGoogleDriveConfig(requestUrl) {
  const clientId = trimOrEmpty(process.env.GOOGLE_DRIVE_CLIENT_ID);
  const clientSecret = trimOrEmpty(process.env.GOOGLE_DRIVE_CLIENT_SECRET);
  const folderId = trimOrEmpty(process.env.GOOGLE_DRIVE_FOLDER_ID);
  const scope = trimOrEmpty(process.env.GOOGLE_DRIVE_SCOPE) || GOOGLE_DRIVE_SCOPE;

  return {
    clientId,
    clientSecret,
    folderId,
    scope,
    redirectUri: resolveRedirectUri(requestUrl),
    tokenPath: resolveTokenPath(),
    configured: Boolean(clientId && clientSecret),
  };
}

export function createGoogleDriveOauthState() {
  return randomBytes(24).toString("hex");
}

export function createGoogleDriveAuthUrl({ requestUrl, state }) {
  const config = resolveGoogleDriveConfig(requestUrl);
  if (!config.configured) {
    throw new Error(
      "Google Drive OAuth is not configured. Set GOOGLE_DRIVE_CLIENT_ID and GOOGLE_DRIVE_CLIENT_SECRET."
    );
  }

  const params = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: "code",
    scope: config.scope,
    access_type: "offline",
    include_granted_scopes: "true",
    prompt: "consent",
    state,
  });

  return `${GOOGLE_OAUTH_AUTH_URL}?${params.toString()}`;
}

async function readGoogleDriveTokenStore(tokenPath) {
  try {
    return JSON.parse(await readFile(tokenPath, "utf8"));
  } catch (error) {
    if (error?.code === "ENOENT") {
      return null;
    }
    throw error;
  }
}

async function writeGoogleDriveTokenStore(tokenPath, value) {
  await mkdir(path.dirname(tokenPath), { recursive: true });
  await writeFile(tokenPath, JSON.stringify(value, null, 2));
}

function tokenRecordFromPayload(payload, existing = null) {
  const now = Date.now();
  return {
    access_token: payload.access_token || existing?.access_token || "",
    refresh_token: payload.refresh_token || existing?.refresh_token || "",
    scope: payload.scope || existing?.scope || GOOGLE_DRIVE_SCOPE,
    token_type: payload.token_type || existing?.token_type || "Bearer",
    expiry_date:
      typeof payload.expires_in === "number" || /^\d+$/.test(String(payload.expires_in || ""))
        ? now + Number(payload.expires_in) * 1000
        : existing?.expiry_date || null,
    id_token: payload.id_token || existing?.id_token || null,
    created_at: existing?.created_at || new Date(now).toISOString(),
    updated_at: new Date(now).toISOString(),
  };
}

async function exchangeToken(params) {
  const response = await fetch(GOOGLE_OAUTH_TOKEN_URL, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
    },
    cache: "no-store",
    body: new URLSearchParams(params).toString(),
  });

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(data?.error_description || data?.error || "Google token exchange failed.");
  }

  return data;
}

export async function exchangeGoogleDriveCode({ requestUrl, code }) {
  const config = resolveGoogleDriveConfig(requestUrl);
  const payload = await exchangeToken({
    client_id: config.clientId,
    client_secret: config.clientSecret,
    code,
    grant_type: "authorization_code",
    redirect_uri: config.redirectUri,
  });

  const stored = tokenRecordFromPayload(payload);
  if (!stored.refresh_token) {
    throw new Error("Google did not return a refresh token. Retry with a fresh consent.");
  }

  await writeGoogleDriveTokenStore(config.tokenPath, stored);
  return stored;
}

async function refreshGoogleDriveAccessToken({ requestUrl, refreshToken, existing }) {
  const config = resolveGoogleDriveConfig(requestUrl);
  const payload = await exchangeToken({
    client_id: config.clientId,
    client_secret: config.clientSecret,
    refresh_token: refreshToken,
    grant_type: "refresh_token",
  });

  const stored = tokenRecordFromPayload(payload, existing);
  await writeGoogleDriveTokenStore(config.tokenPath, stored);
  return stored;
}

async function getValidGoogleDriveToken(requestUrl) {
  const config = resolveGoogleDriveConfig(requestUrl);
  if (!config.configured) {
    return { config, token: null };
  }

  const token = await readGoogleDriveTokenStore(config.tokenPath);
  if (!token) {
    return { config, token: null };
  }

  if (token.expiry_date && Number(token.expiry_date) > Date.now() + 60_000) {
    return { config, token };
  }

  if (!token.refresh_token) {
    throw new Error("Stored Google Drive token is missing a refresh token.");
  }

  const refreshed = await refreshGoogleDriveAccessToken({
    requestUrl,
    refreshToken: token.refresh_token,
    existing: token,
  });

  return { config, token: refreshed };
}

async function googleDriveJson(url, accessToken) {
  const response = await fetch(url, {
    cache: "no-store",
    headers: {
      authorization: `Bearer ${accessToken}`,
      accept: "application/json",
    },
  });

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(data?.error?.message || "Google Drive API request failed.");
  }

  return data;
}

export async function listGoogleDriveFiles({ requestUrl, pageSize = 8 }) {
  const { config, token } = await getValidGoogleDriveToken(requestUrl);
  if (!config.configured) {
    throw new Error("Google Drive OAuth is not configured.");
  }
  if (!token?.access_token) {
    throw new Error("Google Drive is not connected.");
  }

  const params = new URLSearchParams({
    pageSize: String(pageSize),
    orderBy: "modifiedTime desc",
    fields:
      "files(id,name,mimeType,modifiedTime,webViewLink,iconLink,size,parents),nextPageToken",
    includeItemsFromAllDrives: "true",
    supportsAllDrives: "true",
  });

  if (config.folderId) {
    params.set("q", `'${config.folderId.replace(/'/g, "\\'")}' in parents and trashed = false`);
  } else {
    params.set("q", "trashed = false");
  }

  const data = await googleDriveJson(`${GOOGLE_DRIVE_FILES_URL}?${params.toString()}`, token.access_token);
  return {
    files: data.files || [],
    nextPageToken: data.nextPageToken || null,
  };
}

export async function describeGoogleDriveConnection({ requestUrl, includeFiles = false }) {
  const config = resolveGoogleDriveConfig(requestUrl);
  const base = {
    configured: config.configured,
    connected: false,
    scope: config.scope,
    redirectUri: config.redirectUri,
    folderId: config.folderId || null,
    tokenPath: config.tokenPath,
    files: [],
    error: null,
  };

  if (!config.configured) {
    return {
      ...base,
      error:
        "Set GOOGLE_DRIVE_CLIENT_ID and GOOGLE_DRIVE_CLIENT_SECRET to enable Google Drive OAuth.",
    };
  }

  try {
    const { token } = await getValidGoogleDriveToken(requestUrl);
    if (!token?.access_token) {
      return base;
    }

    let files = [];
    if (includeFiles) {
      const response = await listGoogleDriveFiles({ requestUrl, pageSize: 8 });
      files = response.files;
    }

    return {
      ...base,
      connected: true,
      files,
      updatedAt: token.updated_at || token.created_at || null,
      expiresAt: token.expiry_date ? new Date(Number(token.expiry_date)).toISOString() : null,
    };
  } catch (error) {
    return {
      ...base,
      error: error.message,
    };
  }
}
