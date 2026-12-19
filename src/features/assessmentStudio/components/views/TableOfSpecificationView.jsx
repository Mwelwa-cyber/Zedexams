// Assessment Studio — the Table of Specifications view.
//
// A fourth studio surface alongside Build, Preview and Marking key, because
// the Table of Specifications is a fourth DOCUMENT: the learner never sees it,
// it is not part of the marking, and it is the sheet a head teacher asks for
// when they check a teacher's file. It used to exist only as a download button
// on the pre-generation plan panel, which meant a teacher editing a saved paper
// had no way back to it at all.
//
// Derived from the paper as it now stands — not the plan it was generated from
// — because by the time a teacher files this, the questions are the truth about
// what is being assessed.

import TableOfSpecificationPanel from '../TableOfSpecificationPanel'

export default function TableOfSpecificationView({
  blueprint = null,
  questions = [],
  meta = {},
}) {
  // No view chips here: the page's StudioTabs row sits above every view.
  return (
    <section className="sv-view">
      <div className="sv-doc-canvas">
        <TableOfSpecificationPanel
          blueprint={blueprint}
          questions={questions}
          meta={meta}
          heading="Table of Specifications"
        />
      </div>
    </section>
  )
}
