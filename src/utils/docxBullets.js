/**
 * One bullet list for every teacher-tool .docx export.
 *
 * docx's built-in `bullet: { level: 0 }` draws its glyph from the Symbol font.
 * Word on a phone, Google Docs and LibreOffice without that font show an empty
 * box (▯) in front of every item. A custom list with a real "•" in the body
 * font renders the same everywhere.
 *
 * Usage: `new Paragraph({ numbering: { reference: BULLET_REF, level: 0 } })`
 * and `new Document({ numbering: BULLET_NUMBERING, … })`.
 *
 * Pure docx — no app imports — so every exporter chunk stays light.
 */
import { AlignmentType, LevelFormat } from 'docx'

export const BULLET_REF = 'zx-bullets'

export const BULLET_NUMBERING = {
  config: [{
    reference: BULLET_REF,
    levels: [{
      level: 0,
      format: LevelFormat.BULLET,
      text: '•',
      alignment: AlignmentType.LEFT,
      // Same indent docx's default bullet used, so layouts do not shift.
      style: { paragraph: { indent: { left: 720, hanging: 360 } } },
    }],
  }],
}
