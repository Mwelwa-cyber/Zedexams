// functions/noteStructurePrompt.js
//
// Notes document-import: the Claude system/user prompt that turns raw document
// text into `study`-note blocks, plus a tolerant parser. Pure (no Firebase) so
// it is unit-tested directly. The CLIENT does the authoritative validation via
// coerceStudyBlocks (studySchema.js) — this parser only produces best-effort
// JSON and never trusts the model blindly.

// The block vocabulary the model may emit. Mirrors src/features/notes/lib/
// studyBlocks.js — keep in sync if block types change.
const BLOCK_SPEC = `
Allowed block objects (emit a JSON array of these, in reading order):
- { "type":"heading", "level":2|3, "text": "..." }   // level 2 = section, 3 = sub-section
- { "type":"objectives", "items": ["...","..."] }   // 🎯 learning objectives — good as the FIRST block
- { "type":"think", "lines": ["a real-life hook question","what you already know"] }  // 💭 think first
- { "type":"paragraph", "text": "... use **bold** for key terms ..." }
- { "type":"bullets", "items": ["...","..."] }
- { "type":"numbers", "items": ["...","..."] }
- { "type":"keyterms", "rows": [{ "term":"...", "def":"..." }] }
- { "type":"keyidea", "text":"the one key idea" }
- { "type":"note", "lines":["..."] }      // 🧠 remember
- { "type":"tip", "lines":["..."] }       // 💡 study tip
- { "type":"summary", "items":["...","..."] }
- { "type":"quickcheck", "q":"...", "a":"...", "level":"Easy|Medium|Exam Level" }
- { "type":"exam", "q":"...", "a":"..." }
- { "type":"mistake", "wrong":"...", "correct":"..." }
- { "type":"table", "headers":["..."], "rows":[{ "cells":["..."] }] }
- { "type":"picture", "caption":"...", "lines":["describe the diagram"] }  // for a diagram you can SEE described but not extract
- { "type":"image", "assetRef":"<the id from a [[IMAGE:id]] marker>", "caption":"..." }  // ONLY when an [[IMAGE:id]] marker is present`

const SYSTEM_PROMPT = `You convert a textbook/notes document into a structured study note for Zambian CBC learners.
Rewrite the content faithfully and comprehensively into the block format below — do NOT summarize away detail; keep the full teaching content, but organize it with clear section headings, paragraphs, key-term tables, and the occasional quick-check.
${BLOCK_SPEC}

Rules:
- Output ONLY a JSON object: { "blocks": [ ... ], "warnings": [ "..." ] }. No prose outside the JSON.
- Start with a level-2 heading for the topic. Use level-2 headings for major sections so the note is navigable.
- Where you see a marker like [[IMAGE:abc123]], emit an { "type":"image", "assetRef":"abc123", "caption":"..." } block AT THAT POSITION. Never invent assetRef ids; only use ids from markers.
- Prefer keyterms blocks for definitions, summary for end-of-section recaps, quickcheck for self-testing.
- Keep learner-friendly Zambian-English wording. Put warnings (e.g. "input looked truncated") in the warnings array.`

// OCR prompt used by the scanned-PDF path (vision → plain text).
const NOTE_OCR_SYSTEM_PROMPT = `You are an OCR engine. Transcribe the text content of each page image faithfully into clean reading-order plain text (markdown headings/lists allowed). Do not summarize, do not add commentary. If a page contains a diagram you cannot transcribe, write a short line like "[Diagram: <what it shows>]". Output only the transcribed text.`

// The prompt asks for the text in full, so the reply is about as long as the
// input. One call's 8000 tokens hold roughly 30,000 characters of JSON; a part
// this size leaves room for the block structure around the words.
const PART_CHARS = 15000

// Split a long document into parts at a paragraph break, else at a line, else at
// a space, so no sentence or [[IMAGE:id]] marker is cut in half. Joining the
// parts gives back every word.
function splitDocumentText(documentText, maxChars = PART_CHARS) {
  const parts = []
  let rest = String(documentText || '').trim()
  while (rest.length > maxChars) {
    const head = rest.slice(0, maxChars)
    const floor = maxChars / 2
    const cut = ['\n\n', '\n', ' '].map(sep => head.lastIndexOf(sep)).find(i => i > floor) || maxChars
    parts.push(rest.slice(0, cut).trim())
    rest = rest.slice(cut).trim()
  }
  if (rest) parts.push(rest)
  return parts
}

function buildNoteStructureMessages({ fileName = '', documentText = '', part = 1, partCount = 1 }) {
  const position = partCount > 1
    ? `This is part ${part} of ${partCount} of one long document. Convert only this part. ${part > 1 ? 'The note has already started: carry straight on, with no new topic heading or objectives unless this part contains them.' : ''}\n\n`
    : ''
  const user = `File: ${String(fileName || 'document')}\n\n${position}Document text to convert into a study note:\n"""\n${String(documentText || '')}\n"""`
  return [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: user },
  ]
}

function stripFences(raw) {
  if (!raw) return ''
  const fence = String(raw).match(/```(?:json)?\s*([\s\S]*?)\s*```/i)
  return (fence ? fence[1] : String(raw)).trim()
}

// A reply that stopped mid-block (the model ran out of tokens): keep every block
// that was finished, drop the broken last one, and close the open brackets.
// Returns null when not even one block was finished.
function recoverTruncatedNote(text) {
  const start = text.search(/[[{]/)
  if (start < 0) return null
  const open = []
  let inString = false
  let end = -1
  let closers = ''
  for (let i = start; i < text.length; i += 1) {
    const ch = text[i]
    if (inString) {
      if (ch === '\\') i += 1
      else if (ch === '"') inString = false
    } else if (ch === '"') inString = true
    else if (ch === '{' || ch === '[') open.push(ch)
    else if (ch === '}' || ch === ']') {
      open.pop()
      // A block just closed: we are back directly inside the blocks array.
      const shape = open.join('')
      if (ch === '}' && (shape === '{[' || shape === '[')) {
        end = i
        closers = shape === '{[' ? ']}' : ']'
      }
    }
  }
  if (end < 0) return null
  try {
    return JSON.parse(text.slice(start, end + 1) + closers)
  } catch {
    return null
  }
}

// Tolerant parse: accept { blocks, warnings } or a bare blocks array. Keep only
// objects with a string `type`. `truncated` is true when the reply was cut off
// and only its finished blocks were kept. Throws if nothing can be recovered.
function parseStructuredNote(raw) {
  const text = stripFences(raw)
  let data
  let truncated = false
  try {
    data = JSON.parse(text)
  } catch {
    // Prose around the JSON: grab the first {...} or [...] span.
    const span = text.match(/[[{][\s\S]*[\]}]/)
    try {
      data = span ? JSON.parse(span[0]) : null
    } catch {
      data = null
    }
    if (!data) {
      data = recoverTruncatedNote(text)
      truncated = true
    }
    if (!data) throw new Error('Could not parse a JSON note from the model output.')
  }
  const rawBlocks = Array.isArray(data) ? data : Array.isArray(data?.blocks) ? data.blocks : null
  if (!rawBlocks) throw new Error('Model output had no blocks array.')
  const blocks = rawBlocks.filter(b => b && typeof b === 'object' && typeof b.type === 'string')
  const warnings = Array.isArray(data?.warnings) ? data.warnings.filter(w => typeof w === 'string') : []
  return { blocks, warnings, truncated }
}

module.exports = { buildNoteStructureMessages, splitDocumentText, parseStructuredNote, NOTE_OCR_SYSTEM_PROMPT, SYSTEM_PROMPT }
