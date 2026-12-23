import { LockIcon } from '../Icons'

export const SOON = 'Coming soon'

/** The small lock on a part that is not open yet. */
export const Soon = () => <span className="zph-soon"><LockIcon size={15} />{SOON}</span>
