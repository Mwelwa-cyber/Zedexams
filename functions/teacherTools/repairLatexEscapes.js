/**
 * Put back the backslash that JSON ate.
 *
 * The model writes maths as LaTeX inside a JSON string. When it forgets to
 * double the backslash, "\frac{3}{8}" is read as a form feed followed by
 * "rac{3}{8}", and the paper prints "rac{3}{8}". The same happens to \times and
 * \text (a tab), \beta (a backspace), \neq (a new line) and \right (a return).
 *
 * A form feed or a backspace never belongs in a lesson or a question, so any of
 * those in front of a letter is repaired. A tab, a new line or a return can be
 * real, so they are repaired only in front of the rest of a known command.
 */
const REPAIRS = [
  [/\f(?=[a-z])/g, "\\f"],
  [/[\b](?=[a-z])/g, "\\b"],
  [/\t(?=(?:imes|heta|riangle|herefore)(?![a-z])|(?:ext|frac)\{)/g, "\\t"],
  [/\r(?=ightarrow(?![a-z])|ight[)\]}|.\\])/g, "\\r"],
  [/\n(?=eq(?![a-z])\s*[-\d\\a-z({])/g, "\\n"],
];

const repairString = (value) => REPAIRS.reduce((s, [re, to]) => s.replace(re, () => to), value);

/** The same value with every string in it repaired. */
function repairLatexEscapes(value) {
  if (typeof value === "string") return repairString(value);
  if (Array.isArray(value)) return value.map(repairLatexEscapes);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, repairLatexEscapes(v)]));
  }
  return value;
}

module.exports = {repairLatexEscapes};
