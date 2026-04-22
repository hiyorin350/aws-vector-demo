import { signedFetch } from "./aws-http.mjs"

function encodeKeyPath(key) {
  return String(key || "")
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/")
}

function s3ObjectUrl(region, bucketName, key) {
  return `https://${bucketName}.s3.${region}.amazonaws.com/${encodeKeyPath(key)}`
}

export async function getObjectText({ region, bucketName, key, credentials }) {
  const response = await signedFetch({
    url: s3ObjectUrl(region, bucketName, key),
    service: "s3",
    region,
    credentials,
    method: "GET",
  })

  return {
    body: await response.text(),
    contentType: response.headers.get("content-type") || "",
    eTag: response.headers.get("etag")?.replaceAll('"', "") || "",
  }
}

export async function getJsonObject({ region, bucketName, key, credentials }) {
  const response = await getObjectText({ region, bucketName, key, credentials })
  return JSON.parse(response.body)
}

export async function putJsonObject({ region, bucketName, key, value, credentials }) {
  await signedFetch({
    url: s3ObjectUrl(region, bucketName, key),
    service: "s3",
    region,
    credentials,
    method: "PUT",
    body: JSON.stringify(value),
    headers: {
      "content-type": "application/json",
    },
  })
}

export async function deleteObject({ region, bucketName, key, credentials }) {
  await signedFetch({
    url: s3ObjectUrl(region, bucketName, key),
    service: "s3",
    region,
    credentials,
    method: "DELETE",
  })
}
