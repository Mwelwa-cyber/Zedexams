/**
 * An update schema that answers with only the fields it was given.
 *
 * `schema.partial()` makes every field optional, but from zod 4 a field with a
 * `.default()` still FILLS IN when it is missing. Written straight to
 * updateDoc, a one-field change ("archive this class", "set this learner to
 * Active") would then put every other field back to its default: marks to {},
 * passages to [], an admission number to null. A patch must say nothing about
 * what it was not asked to change.
 */

function onlyGiven(input, data) {
  return Object.fromEntries(Object.entries(data).filter(([key]) => input[key] !== undefined))
}

export function patchSchema(schema) {
  return {
    parse: (input) => onlyGiven(input, schema.parse(input)),
    safeParse: (input) => {
      const result = schema.safeParse(input)
      return result.success ? { success: true, data: onlyGiven(input, result.data) } : result
    },
  }
}
