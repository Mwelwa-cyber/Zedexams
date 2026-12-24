import { useMemo, useState } from 'react'
import { useAuth } from '../../../contexts/AuthContext'
import { normalizeTeacherPreferences } from '../../../utils/teacherSettingsCore'
import { useSchoolProfileForm } from '../lib/useSchoolProfileForm'
import SettingsDetailShell from '../components/SettingsDetailShell'
import SchoolProfileLoadError from '../components/SchoolProfileLoadError'
import FieldRow from '../components/fields/FieldRow'
import OptionCards from '../components/fields/OptionCards'
import { useSettingsSave } from '../lib/useSettingsSave'

const DIFFICULTY_OPTIONS = [
  { value: 'easy', title: 'Gentle', hint: 'More easy questions, fewer hard ones.' },
  { value: 'mixed', title: 'Mixed', hint: 'The usual mix for the class.' },
  { value: 'hard', title: 'Challenging', hint: 'More questions that need working out.' },
]

function editable(prefs) {
  return { assessmentDifficulty: prefs.ai.assessmentDifficulty }
}

// The starting difficulty and length of a new test paper: difficulty on the
// users doc, length on schoolProfiles. One Save writes both. Homework difficulty
// had a box here until the Homework studio was removed; the save merges over the
// stored preferences, so a saved choice stays.
export default function SmartDefaultsPanel() {
  const { userProfile, updateProfileFields } = useAuth()
  const source = normalizeTeacherPreferences(userProfile?.teacherPreferences)
  const [form, setForm] = useState(() => editable(source))
  const school = useSchoolProfileForm()
  const { run, saving, saved, error } = useSettingsSave()

  // The duration slice lives on schoolProfiles — while it can't load, only
  // that half is gated; the users-doc difficulty knobs stay editable.
  const dirty = useMemo(
    () => JSON.stringify(form) !== JSON.stringify(editable(source)) || school.dirty,
    [form, source, school.dirty],
  )

  const onSave = () =>
    run(async () => {
      const latest = normalizeTeacherPreferences(userProfile?.teacherPreferences)
      const next = { ...latest, ai: { ...latest.ai, ...form } }
      await updateProfileFields({ teacherPreferences: next })
      // Reflect the normalized value back so the form isn't left "dirty"
      // against the freshly saved profile — unless it was changed again while
      // the save was on its way.
      setForm((now) => (now === form ? editable(normalizeTeacherPreferences(next)) : now))
      if (school.dirty) await school.save()
    })

  return (
    <SettingsDetailShell
      rowId="defaults"
      saveBar={{ onSave, saving, saved, error, dirty, disabled: !dirty }}
    >
      <SchoolProfileLoadError school={school} />
      <section className="tset-section">
        <h2 className="tset-section__title">Test paper difficulty</h2>
        <p className="tset-section__hint">
          The difficulty chosen for you when you create a test paper with AI. You
          can change it for each paper.
        </p>
        <OptionCards
          label="Test paper difficulty"
          value={form.assessmentDifficulty}
          onChange={(assessmentDifficulty) => setForm((f) => ({ ...f, assessmentDifficulty }))}
          options={DIFFICULTY_OPTIONS}
        />
      </section>

      <section className="tset-section">
        <h2 className="tset-section__title">Test paper length</h2>
        <div className="tset-grid">
          <FieldRow
            label="Usual length in minutes"
            htmlFor="sd-duration"
            help="Filled in for you on new test and exam papers. You can change it for each paper."
          >
            <input
              id="sd-duration"
              className="studio-input"
              type="number"
              min={10}
              max={240}
              value={school.form.defaultDuration ?? ''}
              disabled={school.loading || school.loadError}
              onChange={(e) =>
                school.patch({
                  defaultDuration: e.target.value === '' ? null : Number(e.target.value),
                })
              }
              placeholder="e.g. 90"
            />
          </FieldRow>
        </div>
      </section>
    </SettingsDetailShell>
  )
}
