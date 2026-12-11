/**
 * Re-export only. The rules live in the shared secondary-SBA package.
 *
 * @see functions/shared/sbaSecondary/spec.js
 *
 * How many tasks a form has, what each is worth and which marking style a task
 * type carries are read by BOTH the studio (this side) and the
 * `generateSecondarySbaTask` Cloud Function. A second copy here would let the
 * studio offer a task the server refuses. DO NOT ADD A RULE HERE.
 */
export * from '../../functions/shared/sbaSecondary/spec.js'
