/**
 * Where the light is while Puff says a line that names more than one box or
 * button: always one light, on the thing the voice has come to.
 *
 * `looks` is [first place, words of the line, the place from those words on, ...].
 */

// A full stop takes as long to say as seven letters, a comma as three.
const long = (t) => t.length + 7 * (t.match(/[.?!](?=\s|$)/g)?.length ?? 0) + 3 * (t.match(/[,;:]/g)?.length ?? 0)

/** The place named when `share` of the line (0 to 1) has been said. */
export function placeAt(looks, words, share) {
  let at = looks[0]
  for (let i = 1; i < looks.length; i += 2) if (share >= long(words.slice(0, words.indexOf(looks[i]))) / long(words)) at = looks[i + 1]
  return at
}

/** Where the light stays when the line has ended: on what Puff waits for, or on the last thing named. */
export const restAt = (looks, waitsFor) => (waitsFor && looks.includes(waitsFor) ? waitsFor : looks.at(-1))

/** The other things that count as doing what Puff asked: "Press Save draft, or Send for checking". */
export const orElse = (looks = []) => looks.filter((_, i) => i > 1 && i % 2 === 0 && /^or (?!choose|type)/.test(looks[i - 1]))
