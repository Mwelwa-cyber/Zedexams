/**
 * The longest name a person can type for themselves, in characters.
 *
 * 80 fits the longest real names comfortably (several given names plus two
 * surnames) and keeps a name from pushing menus, cards and register rows off
 * the screen. Enforced on the inputs with `maxLength`; layouts that show a
 * name also wrap or cut it, so an older, longer name still displays safely.
 */
export const NAME_MAX_LENGTH = 80
