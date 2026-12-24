// One labelled card on the learner Settings screens. The label and its card sit
// in one element, so the page column's 20px gap falls between groups and not
// between a label and the card it names.

import '../settingsGroup.css'

export default function SettingsGroup({ id, title, children }) {
  return (
    <section className="lhx-set-sec" aria-label={title}>
      <h2 className="lhx-set-head" id={id}>{title}</h2>
      <div className="lhx-set-group">{children}</div>
    </section>
  )
}
