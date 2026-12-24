/**
 * PageOutline: what a learner page shows while its own code is downloading.
 *
 * On a slow connection that takes seconds, and the page used to be blank under
 * a 2px line. It is the shared learner loading shape, inside the menu, which
 * stays usable. No Try again: nothing here can ask for the code a second time.
 */
import LearnerLoading from '../../../shared/components/LearnerLoading'

export default function PageOutline() {
  return <LearnerLoading />
}
