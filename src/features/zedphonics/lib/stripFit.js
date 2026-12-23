/**
 * The room a game has under its strip: one thin line along the top that holds
 * the buttons and the points, so the game gets the whole width (the owner's
 * ask; the other screens keep their buttons at the sides). `strip` and `gap`
 * are laid out in zedphonics.css.
 */
export function underStrip({ wide, w, h }) {
  const [strip, gap] = wide ? [76, 14] : [52, 6]
  return wide
    ? { strip, gap, wide, midW: Math.min(w - 64, 1840), midH: h - 64 - strip - gap }
    : { strip, gap, wide, midW: w - 36, midH: h - 12 - strip - gap }
}
