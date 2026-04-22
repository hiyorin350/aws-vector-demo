import { signAwsRequest } from "./aws-sigv4";

function buildAwsError(response, parsedBody, rawBody) {
  const code =
    parsedBody?.__type?.split("#").pop() ||
    parsedBody?.code ||
    parsedBody?.Code ||
    `HTTP ${response.status}`;

  const message =
    parsedBody?.message || parsedBody?.Message || rawBody || response.statusText || "Request failed.";

  return new Error(`${code}: ${message}`);
}

export async function signedJsonRequest({
  url,
  service,
  region,
  credentials,
  body = {},
  headers = {},
}) {
  const payload = JSON.stringify(body);
  const signedHeaders = signAwsRequest({
    method: "POST",
    url,
    service,
    region,
    credentials,
    headers: {
      accept: "application/json",
      "content-type": "application/json",
      ...headers,
    },
    body: payload,
  });

  const response = await fetch(url, {
    method: "POST",
    cache: "no-store",
    headers: signedHeaders,
    body: payload,
  });

  const rawBody = await response.text();
  let parsedBody = null;

  if (rawBody) {
    try {
      parsedBody = JSON.parse(rawBody);
    } catch {
      parsedBody = null;
    }
  }

  if (!response.ok) {
    throw buildAwsError(response, parsedBody, rawBody);
  }

  return parsedBody ?? {};
}
