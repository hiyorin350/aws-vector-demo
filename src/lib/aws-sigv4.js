import { createHash, createHmac } from "node:crypto";

function sha256Hex(payload) {
  return createHash("sha256").update(payload).digest("hex");
}

function hmac(key, value, encoding) {
  return createHmac("sha256", key).update(value, "utf8").digest(encoding);
}

function encodeRfc3986(value) {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

function normalizePathname(pathname) {
  if (!pathname || pathname === "/") {
    return "/";
  }

  return (
    pathname
      .split("/")
      .map((segment, index) => {
        if (index === 0) {
          return "";
        }
        return encodeRfc3986(decodeURIComponent(segment));
      })
      .join("/") || "/"
  );
}

function canonicalQueryString(searchParams) {
  return [...searchParams.entries()]
    .sort(([leftKey, leftValue], [rightKey, rightValue]) => {
      if (leftKey === rightKey) {
        return leftValue.localeCompare(rightValue);
      }
      return leftKey.localeCompare(rightKey);
    })
    .map(([key, value]) => `${encodeRfc3986(key)}=${encodeRfc3986(value)}`)
    .join("&");
}

function formatAmzDate(now) {
  return now.toISOString().replace(/[:-]|\.\d{3}/g, "");
}

export function signAwsRequest({
  method = "POST",
  url,
  service,
  region,
  headers = {},
  body = "",
  credentials,
  now = new Date(),
}) {
  const requestUrl = url instanceof URL ? url : new URL(url);
  const bodyBuffer = Buffer.isBuffer(body) ? body : Buffer.from(body, "utf8");
  const amzDate = formatAmzDate(now);
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = sha256Hex(bodyBuffer);

  const canonicalHeadersObject = {};
  for (const [headerName, value] of Object.entries(headers)) {
    canonicalHeadersObject[headerName.toLowerCase()] = String(value)
      .trim()
      .replace(/\s+/g, " ");
  }

  canonicalHeadersObject.host = requestUrl.host;
  canonicalHeadersObject["x-amz-date"] = amzDate;
  canonicalHeadersObject["x-amz-content-sha256"] = payloadHash;

  if (credentials.sessionToken) {
    canonicalHeadersObject["x-amz-security-token"] = credentials.sessionToken;
  }

  const sortedHeaderNames = Object.keys(canonicalHeadersObject).sort();
  const canonicalHeaders = sortedHeaderNames
    .map((headerName) => `${headerName}:${canonicalHeadersObject[headerName]}\n`)
    .join("");
  const signedHeaders = sortedHeaderNames.join(";");

  const canonicalRequest = [
    method.toUpperCase(),
    normalizePathname(requestUrl.pathname),
    canonicalQueryString(requestUrl.searchParams),
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");

  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    sha256Hex(Buffer.from(canonicalRequest, "utf8")),
  ].join("\n");

  const kDate = hmac(`AWS4${credentials.secretAccessKey}`, dateStamp);
  const kRegion = createHmac("sha256", kDate).update(region, "utf8").digest();
  const kService = createHmac("sha256", kRegion).update(service, "utf8").digest();
  const kSigning = createHmac("sha256", kService).update("aws4_request", "utf8").digest();
  const signature = createHmac("sha256", kSigning).update(stringToSign, "utf8").digest("hex");

  return {
    ...canonicalHeadersObject,
    authorization: `AWS4-HMAC-SHA256 Credential=${credentials.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
  };
}
