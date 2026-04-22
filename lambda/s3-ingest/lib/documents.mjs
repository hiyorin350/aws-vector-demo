import path from "node:path"

export const DEFAULT_SUFFIXES = [".txt", ".md", ".markdown", ".html", ".htm", ".csv", ".json"]

const HTML_BREAK_TAGS = /<\/(p|div|section|article|li|tr|td|th|h[1-6]|br)>/gi
const HTML_TAGS = /<[^>]+>/g
const HTML_COMMENTS = /<!--[\s\S]*?-->/g
const HTML_SCRIPTS = /<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi

function decodeHtmlEntities(value) {
  return value
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
  }

function htmlToText(html) {
  return decodeHtmlEntities(
    html
      .replace(HTML_COMMENTS, " ")
      .replace(HTML_SCRIPTS, " ")
      .replace(HTML_BREAK_TAGS, "\n")
      .replace(HTML_TAGS, " ")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
  ).trim()
}

export function parseConfiguredSuffixes(value) {
  if (!value) {
    return DEFAULT_SUFFIXES
  }

  const configured = String(value)
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean)
    .map((item) => (item.startsWith(".") ? item : `.${item}`))

  return configured.length ? configured : DEFAULT_SUFFIXES
}

export function isSupportedTextDocument({ key, contentType, supportedSuffixes }) {
  const lowerKey = String(key || "").toLowerCase()
  const normalizedType = String(contentType || "").split(";")[0].trim().toLowerCase()

  if (supportedSuffixes.some((suffix) => lowerKey.endsWith(suffix))) {
    return true
  }

  return (
    normalizedType.startsWith("text/") ||
    normalizedType === "application/json" ||
    normalizedType === "application/ld+json" ||
    normalizedType === "application/xml" ||
    normalizedType === "text/xml"
  )
}

export function extractDocumentText({ key, contentType, body }) {
  const lowerKey = String(key || "").toLowerCase()
  const normalizedType = String(contentType || "").split(";")[0].trim().toLowerCase()
  const raw = String(body || "")

  if (lowerKey.endsWith(".html") || lowerKey.endsWith(".htm") || normalizedType === "text/html") {
    return htmlToText(raw)
  }

  return raw.trim()
}

export function buildDocumentTitle(key) {
  const filename = path.basename(String(key || "document"))
  const extension = path.extname(filename)
  const stem = extension ? filename.slice(0, -extension.length) : filename

  return stem.replace(/[-_]+/g, " ").trim() || "untitled"
}

export function inferCategoryFromKey(key) {
  const dirname = path.posix.dirname(String(key || ""))
  if (!dirname || dirname === ".") {
    return "s3"
  }

  return dirname
}
