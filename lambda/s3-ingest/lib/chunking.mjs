const DEFAULT_TARGET_CHARS = 600
const DEFAULT_OVERLAP_CHARS = 100

function clampPositiveInteger(value, fallback) {
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return fallback
  }
  return Math.floor(parsed)
}

function normalizeText(value) {
  return String(value || "")
    .replace(/\r\n/g, "\n")
    .replace(/\u0000/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

function splitParagraphs(text) {
  return text
    .split(/\n\s*\n/g)
    .map((item) => item.trim())
    .filter(Boolean)
}

function splitSentences(text) {
  const matches = text.match(/[^。！？!?]+[。！？!?]?|.+$/g)
  return (matches || [text]).map((item) => item.trim()).filter(Boolean)
}

function findBoundary(text, start, target) {
  const preferredChars = ["\n", "。", "！", "？", ".", "!", "?", "、", " "]
  const minimum = Math.max(start + 1, target - 80)

  for (let index = target; index >= minimum; index -= 1) {
    if (preferredChars.includes(text[index])) {
      return index + 1
    }
  }

  return target
}

function sliceLongText(text, targetChars, overlapChars) {
  const pieces = []
  const maxChars = Math.max(targetChars, overlapChars + 1)
  let cursor = 0

  while (cursor < text.length) {
    const idealEnd = Math.min(text.length, cursor + maxChars)
    const end = idealEnd >= text.length ? text.length : findBoundary(text, cursor, idealEnd)
    const piece = text.slice(cursor, end).trim()
    if (piece) {
      pieces.push(piece)
    }

    if (end >= text.length) {
      break
    }

    cursor = Math.max(end - overlapChars, cursor + 1)
  }

  return pieces
}

function expandParagraphs(paragraphs, targetChars, overlapChars) {
  const pieces = []

  for (const paragraph of paragraphs) {
    if (paragraph.length <= Math.floor(targetChars * 1.2)) {
      pieces.push(paragraph)
      continue
    }

    const sentences = splitSentences(paragraph)
    for (const sentence of sentences) {
      if (sentence.length <= Math.floor(targetChars * 1.2)) {
        pieces.push(sentence)
      } else {
        pieces.push(...sliceLongText(sentence, targetChars, overlapChars))
      }
    }
  }

  return pieces
}

function mergePieces(pieces, targetChars) {
  const chunks = []
  let current = ""

  for (const piece of pieces) {
    const separator = current ? "\n\n" : ""
    if (current && current.length + separator.length + piece.length > targetChars) {
      chunks.push(current)
      current = piece
      continue
    }

    current += `${separator}${piece}`
  }

  if (current) {
    chunks.push(current)
  }

  return chunks
}

function applyChunkOverlap(chunks, overlapChars) {
  if (overlapChars <= 0) {
    return chunks
  }

  return chunks.map((chunk, index) => {
    if (index === 0) {
      return chunk
    }

    const overlap = chunks[index - 1].slice(-overlapChars).trim()
    if (!overlap || chunk.startsWith(overlap)) {
      return chunk
    }

    return `${overlap}\n\n${chunk}`.trim()
  })
}

export function splitIntoChunks(text, options = {}) {
  const targetChars = clampPositiveInteger(options.targetChars, DEFAULT_TARGET_CHARS)
  const overlapChars = Math.min(
    clampPositiveInteger(options.overlapChars, DEFAULT_OVERLAP_CHARS),
    Math.max(0, targetChars - 1)
  )

  const normalized = normalizeText(text)
  if (!normalized) {
    return []
  }

  const paragraphs = splitParagraphs(normalized)
  const pieces = expandParagraphs(
    paragraphs.length ? paragraphs : [normalized],
    targetChars,
    overlapChars
  )
  const merged = mergePieces(pieces, targetChars)

  return applyChunkOverlap(merged, overlapChars).map((value, index) => ({
    index,
    text: value,
  }))
}
