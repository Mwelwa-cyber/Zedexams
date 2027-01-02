/** "a line labelled P to the cell wall, Q to the nucleus" → ["P", "Q"]. A number
 * counts only where it is given a part: "1 = nucleus". */
function pointerLetters(prompt) {
  const text = String(prompt || "");
  // The question names none, so none are wanted (aiPaperToSections.js).
  if (/^\s*no letters\b/i.test(text)) return [];
  if (!/\b(?:label+(?:ed|s)?|letter(?:ed|s)?|marked|lines?|pointers?)\b/i.test(text)) return [];
  const found = text.match(/(?<![A-Za-z0-9'-])[P-Z](?![A-Za-z0-9'-])|(?<![A-Za-z0-9'.-])[1-9](?=\s*=\s*[A-Za-z])|(?<![A-Za-z0-9'-])[A-H](?=\s*(?:=|:|–|—|to\b|point(?:s|ing)?\b|on\b|\())/g) || [];
  return [...new Set(found)].slice(0, 8);
}

module.exports = {pointerLetters};
