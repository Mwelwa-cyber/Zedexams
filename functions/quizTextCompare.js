/**
 * Telling two generated options (or questions) apart when they differ only in
 * a number, a sign or a symbol. Pure.
 *
 * The quality checks compare text with every non-word character removed, which
 * is right for wording and wrong for maths: "-8" and "8" became one option,
 * and "<" and ">" both became nothing, so valid Integers and Algebra questions
 * were thrown away.
 */

/** Identity for a duplicate check: case and spacing do not matter, every
 * symbol does. */
function optionKey(text) {
  return String(text || "").toLowerCase().replace(/\s+/g, " ").trim();
}

// Numbers (with their decimals), and the symbols that change a value. A hyphen
// counts only beside a space, a number or a one-letter variable, so
// "well-known" and "well known" stay the same wording.
const MATHS_TOKEN =
  /\d+(?:[.,]\d+)*|[+<>=≠≤≥×÷*/^%°√²³−±]|(?<![\p{L}\d])-|-(?=\s|\d|\p{L}(?!\p{L}))/gu;

/** The numbers and signs of a text, in order. Two texts with different
 * signatures are different answers however alike their words are. */
function mathsSignature(text) {
  return (String(text || "").toLowerCase().match(MATHS_TOKEN) || [])
      .join(" ").replace(/−/g, "-");
}

module.exports = {optionKey, mathsSignature};
