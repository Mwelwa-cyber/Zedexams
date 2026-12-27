/**
 * Repair the glyph substitutions some CDC syllabus PDFs leave behind when
 * their text is extracted.
 *
 * Those PDFs use a font whose ligatures and punctuation are stored under the
 * code points of accented capitals, so extraction produces text like
 *
 *   "diÛerent places … (School Î pupils, teachers … priestÈ)"
 *   "how do I get to the police station?Ó ÒWhere can I Ünd a hospital?"
 *
 * which reached the old weekly syllabus audit verbatim. The mapping, read off
 * real stored outcomes:
 *
 *   Û  the fi / ff ligature   ("Ûrst" → "first", "diÛerent" → "different")
 *   Ü  the fi ligature        (seen in "Ünd")
 *   Î  a dash                 ("School Î pupils" → "School – pupils")
 *   È  an ellipsis            ("workÈ)" → "work…)")
 *   Ò  an opening quote, Ó a closing one
 *
 * A character is only rewritten when it sits beside lowercase text, spaces or
 * punctuation — never next to another capital (an opening quote may precede
 * one) — so a real "ÎLE" or "ÉCOLE"
 * heading in a French or Zambian-language syllabus is left alone.
 *
 * Pure, no imports.
 */

const NOT_CAPITAL = "(?<![A-ZÀ-Þ])";
const NOT_CAPITAL_AFTER = "(?![A-ZÀ-Þ])";

// After a letter, the ligature is "ff" when a vowel follows or the word
// ends there (different, effect, offer, staff); otherwise "fi" (specific,
// benefit, profile). At the start of a word it is always "fi" (first, find).
function repairLigature(text) {
  return text
      .replace(/(?<=[a-z])[ÛÜ](?=[aeou]|[^a-zA-Z]|$)/g, "ff")
      .replace(/(?<![A-ZÀ-Þ])[ÛÜ](?![A-ZÀ-Þ])/g, "fi");
}

function repairExtractedText(value) {
  if (typeof value !== "string" || !value) return value;
  if (!/[ÛÜÎÈÒÓ]/.test(value)) return value;
  let text = repairLigature(value);
  text = text
      .replace(new RegExp(`${NOT_CAPITAL}\\s*Î\\s*${NOT_CAPITAL_AFTER}`, "g"), " – ")
      .replace(new RegExp(`${NOT_CAPITAL}È${NOT_CAPITAL_AFTER}`, "g"), "…")
      // An opening quote is normally followed by a capital ("ÒWhere"), so only
      // the side before it is checked.
      .replace(new RegExp(`${NOT_CAPITAL}Ò`, "g"), "“")
      .replace(new RegExp(`${NOT_CAPITAL}Ó${NOT_CAPITAL_AFTER}`, "g"), "”");
  return text.replace(/[ \t]{2,}/g, " ");
}

module.exports = {repairExtractedText};
