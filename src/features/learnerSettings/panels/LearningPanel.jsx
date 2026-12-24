// Learning preferences panel — /settings/learning: grade, the subjects to show
// first, sound, and app language (only while there is more than one to pick).
//
// Only controls with something behind them are here. Quiz difficulty, default
// quiz mode, timers, hints, read-aloud speeds and the rest used to be drawn
// too, and no quiz or reader ever read them. Their stored values stay on
// `learningPrefs`; nothing here writes that field any more.

import { useSettingsSave } from '../components/SaveContext'
import { Panel, Section, SelectField, Toggle } from '../components/ui'
import LanguageToggle from '../../../shared/components/LanguageToggle'
import { resolveSetupSubjects, togglePickedSubject } from '../../../shared/utils/learnerSubjects'
import { getGradeSubjects } from '../../../config/curriculum'
import { GRADE_NUMBERS } from '../lib/learnerPrefs'
import useAllSounds from '../lib/useAllSounds'
import { CAN_CHOOSE_LANGUAGE } from '../../../i18n'

export default function LearningPanel({ section }) {
  const { commit, profile, readProfile } = useSettingsSave()
  const [soundsOn, setSoundsOn] = useAllSounds()

  // A learner may be saved in a grade that has not opened: show theirs, never
  // the first one on the list in its place.
  const saved = Number(profile?.grade)
  const grades = GRADE_NUMBERS.map((g) => ({ value: String(g), label: `Grade ${g}` }))
  if (saved && !GRADE_NUMBERS.includes(saved)) grades.push({ value: String(saved), label: `Grade ${saved} (coming soon)` })

  const subjects = getGradeSubjects(profile?.grade)
  const subjectIds = subjects.map((s) => s.id)
  const picked = resolveSetupSubjects(profile?.learnerSubjects, subjectIds)
  const toggleSubject = (id) => commit({
    learnerSubjects: togglePickedSubject(readProfile().learnerSubjects, subjectIds, id),
  })

  return (
    <Panel section={section}>
      <Section title="Study setup">
        <div className="lset-grid">
          <SelectField
            label="Grade"
            value={String(profile?.grade ?? 4)}
            onChange={(v) => commit({ grade: Number(v) })}
            options={grades}
          />
        </div>
      </Section>

      {subjects.length > 0 && (
        <Section
          title="Your subjects"
          hint="The ones you pick come first on Home, Notes and My progress. The others stay below them."
        >
          {subjects.map((s) => (
            <Toggle
              key={s.id}
              title={s.label}
              checked={picked.includes(s.id)}
              onChange={() => toggleSubject(s.id)}
            />
          ))}
        </Section>
      )}

      <Section title="Sound">
        <Toggle
          title="Sound effects"
          hint="Quiz and game sounds on this device."
          checked={soundsOn}
          onChange={setSoundsOn}
        />
      </Section>

      {CAN_CHOOSE_LANGUAGE && (
        <Section title="App language" hint="The language of buttons, labels and menus.">
          <div className="lset-toggle">
            <div className="lset-toggle__text">
              <p className="lset-toggle__title">Interface language</p>
              <p className="lset-toggle__hint">Applies instantly across the app.</p>
            </div>
            <LanguageToggle compact />
          </div>
        </Section>
      )}
    </Panel>
  )
}
