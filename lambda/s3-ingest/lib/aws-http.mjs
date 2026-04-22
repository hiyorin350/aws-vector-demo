import { signAwsRequest } from "./aws-sigv4.mjs"

function buildAwsError(response, parsedBody, rawBody) {
  const code =
    parsedBody?.__type?.split("#").pop() ||
    parsedBody?.code ||
    parsedBody?.Code ||
    `HTTP ${response.status}`

  const message =
    parsedBody?.message || parsedBody?.Message || rawBody || response.statusText || "Request failed."

  return new Error(`${code}: ${message}`)
}

export async function signedFetch({
  url,
  service,
  region,
  credentials,
  method = "POST",
  body = "",
  headers = {},
}) {
  const signedHeaders = signAwsRequest({
    method,
    url,
    service,
    region,
    credentials,
    headers,
    body,
  })

  const response = await fetch(url, {
    method,
    headers: signedHeaders,
    body: method === "GET" || method === "HEAD" ? undefined : body,
  })

  if (!response.ok) {
    const rawBody = await response.text()
    let parsedBody = null

    if (rawBody) {
      try {
        parsedBody = JSON.parse(rawBody)
      } catch {
        parsedBody = null
      }
    }

    throw buildAwsError(response, parsedBody, rawBody)
  }

  return response
}

export async function signedJsonRequest({
  url,
  service,
  region,
  credentials,
  body = {},
  headers = {},
}) {
  const payload = JSON.stringify(body)
  const response = await signedFetch({
    url,
    service,
    region,
    credentials,
    method: "POST",
    body: payload,
    headers: {
      accept: "application/json",
      "content-type": "application/json",
      ...headers,
    },
  })

  const rawBody = await response.text()
  if (!rawBody) {
    return {}
  }

  return JSON.parse(rawBody)
}
