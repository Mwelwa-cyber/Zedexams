// functions/noteImport.js
//
// Server glue for Notes document import. Anthropic-only:
//   • runNoteImport — document text → study blocks (best-effort JSON; client
//     validates with coerceStudyBlocks). A long document goes in parts, run
//     together, because one reply cannot hold it.
//   • runNoteOcr    — page images → plain text (vision), for the scanned path
// Both are thin wrappers over aiService.callAnthropic. assertDailyLimit / app
// check / role gating live in the index.js callables that call these.

const { HttpsError } = require('firebase-functions/v2/https')
const { callAnthropic } = require('./aiService')
const { buildNoteStructureMessages, splitDocumentText, parseStructuredNote, NOTE_OCR_SYSTEM_PROMPT } = require('./noteStructurePrompt')

const STRUCTURE_MODEL = process.env.NOTE_IMPORT_MODEL || undefined // default = aiService default (Sonnet)

async function structurePart({ documentText, fileName, part, partCount, apiKey, uid }) {
  const messages = buildNoteStructureMessages({ fileName, documentText, part, partCount })
  const systemPrompt = messages[0].content
  const userMessages = [{ role: 'user', content: messages[1].content }]
  let cutShort = false
  const raw = await callAnthropic(apiKey, {
    systemPrompt,
    messages: userMessages,
    maxTokens: 8000,
    temperature: 0.2,
    json: true,
    model: STRUCTURE_MODEL,
    track: { uid, tool: 'structureImportedNote' },
    onReply: (reply) => { cutShort = reply.truncated },
  })
  let note
  try {
    note = parseStructuredNote(raw)
  } catch (err) {
    console.error('[noteImport] unreadable reply', { part, partCount, cutShort }, err.message)
    throw new HttpsError('internal', 'The AI reply could not be read. Please try again.')
  }
  const { blocks, warnings } = note
  if (note.truncated || cutShort) {
    warnings.push(partCount > 1
      ? `The end of part ${part} of ${partCount} may be missing. Please check the note against your document.`
      : 'The end of the note may be missing. Please check it against your document.')
  }
  return { blocks, warnings }
}

// Returns { blocks, warnings } for the whole document, in reading order.
async function runNoteImport({ documentText, fileName = '', apiKey, uid }) {
  const parts = splitDocumentText(documentText)
  const notes = await Promise.all(parts.map((text, i) => structurePart({
    documentText: text, fileName, part: i + 1, partCount: parts.length, apiKey, uid,
  })))
  return {
    blocks: notes.flatMap(n => n.blocks),
    warnings: notes.flatMap(n => n.warnings),
  }
}

// pages: [{ pageNumber, dataUrl }]. Returns { text, warnings } — concatenated
// transcription, and a warning when the reply was cut short.
// Image content shape mirrors scannedQuizImport.js buildClaudeMessages (lines 536-538):
//   { type: "image", source: { type: "base64", media_type, data } }
// This is the standard Anthropic vision content block that callAnthropic passes through.
// Vision input guards, matching scannedQuizImport.js: only image types
// Anthropic accepts, and a per-image byte cap to avoid abuse.
const OCR_ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
const OCR_MAX_IMAGE_BYTES = 5 * 1024 * 1024 // ~5 MB decoded per page
const OCR_MAX_TOKENS = 8000
// Above what OCR_MAX_TOKENS can produce, so the tokens are the only limit.
const OCR_TEXT_CAP = 60000

async function runNoteOcr({ pages, apiKey, uid }) {
  const content = []
  const sent = []
  for (const p of pages) {
    const m = String(p?.dataUrl || '').match(/^data:(image\/[a-z0-9.+-]+);base64,([a-z0-9+/=\s]+)$/i)
    if (!m) continue
    const mediaType = m[1].toLowerCase()
    if (!OCR_ALLOWED_MIME.has(mediaType)) continue
    const data = m[2].replace(/\s+/g, '')
    // base64 decodes to ~3/4 of its length; skip pages over the cap.
    if (data.length * 0.75 > OCR_MAX_IMAGE_BYTES) continue
    sent.push(p.pageNumber)
    content.push({ type: 'text', text: `Page ${p.pageNumber}` })
    content.push({ type: 'image', source: { type: 'base64', media_type: mediaType, data } })
  }
  if (content.length === 0) return { text: '', warnings: [] }
  let cutShort = false
  const raw = await callAnthropic(apiKey, {
    systemPrompt: NOTE_OCR_SYSTEM_PROMPT,
    messages: [{ role: 'user', content }],
    maxTokens: OCR_MAX_TOKENS,
    temperature: 0,
    textCap: OCR_TEXT_CAP,
    track: { uid, tool: 'ocrNotePages' },
    onReply: (reply) => { cutShort = reply.truncated },
  })
  const warnings = cutShort
    ? [`Some text near the end of pages ${sent[0]} to ${sent[sent.length - 1]} may be missing. Please check the note against your document.`]
    : []
  return { text: String(raw || '').trim(), warnings }
}

module.exports = { runNoteImport, runNoteOcr }
