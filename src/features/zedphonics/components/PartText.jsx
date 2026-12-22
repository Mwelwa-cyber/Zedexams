/** The letters of one part of a word. In the "ke" of cake the e is quiet, so it is drawn paler. */
export default function PartText({ part: { text, quiet } }) {
  return quiet ? <>{text.slice(0, -1)}<span className="zph-quiet">{text.at(-1)}</span></> : text
}
