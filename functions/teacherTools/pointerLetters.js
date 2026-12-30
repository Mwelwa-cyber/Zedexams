/** "a line labelled P to the cell wall, Q to the nucleus" → ["P", "Q"]. */
function pointerLetters(prompt) {
  const text = String(prompt || "");
  if (!/\b(?:label+(?:ed|s)?|letter(?:ed|s)?|marked|lines?|pointers?)\b/i.test(text)) return [];
  const found = text.match(/(?<![A-Za-z0-9'-])[P-Z](?![A-Za-z0-9'-])|(?<![A-Za-z0-9'-])[A-H](?=\s*(?:=|:|–|—|to\b|point(?:s|ing)?\b|on\b|\())/g) || [];
  return [...new Set(found)].slice(0, 8);
}

module.exports = {pointerLetters};
