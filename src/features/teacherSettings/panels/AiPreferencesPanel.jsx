import { useMemo, useState } from 'react'
import { useAuth } from '../../../contexts/AuthContext'
import { normalizeTeacherPreferences } from '../../../utils/teacherSettingsCore'
import { PAGE_BUDGET_CARDS, toStoredPreferences, withPageBudget } from '../../../utils/lessonPlanFormat'
import { TEACHING_LANGUAGES } from '../../../config/zambia'
import SettingsDetailShell from '../components/SettingsDetailShell'
import FieldRow from '../components/fields/FieldRow'
import SelectField from '../components/fields/SelectField'
import OptionCards from '../components/fields/OptionCards'
import ToggleRow from '../components/fields/ToggleRow'
import { useSettingsSave } from '../lib/useSettingsSave'

const INCLUDE_META = [
  { key: 'competencies', title: 'Competencies', hint: 'List the key competencies each lesson builds.' },
  { key: 'specificOutcomes', title: 'Specific outcomes', hint: 'State the specific learning outcomes.' },
  { key: 'teachingAids', title: 'Teaching aids', hint: 'Suggest teaching and learning aids.' },
  { key: 'homework', title: 'Homework', hint: 'End lessons with a homework task.' },
  { key: 'exercises', title: 'Exercises', hint: 'Include practice exercises for learners.' },
  { key: 'reflection', title: 'Reflection', hint: 'Add a lesson evaluation / reflection section.' },
]

function editable(prefs) {
  const { teachingLanguage, preferredEnglish, include } = prefs.ai
  return { pageBudget: prefs.lessonPlanFormat.pageBudget, teachingLanguage, preferredEnglish, include }
}

// How generated content is written: lesson plan length, language of
// instruction, English variant and which sections to include. Applied by the
// studios via src/utils/teacherDefaults (seeding + prompt lines) — set once,
// every generation follows.
export default function AiPreferencesPanel() {
  const { userProfile, updateProfileFields } = useAuth()
  const source = normalizeTeacherPreferences(userProfile?.teacherPreferences)
  const [form, setForm] = useState(() => editable(source))
  const { run, saving, saved, error } = useSettingsSave()

  const dirty = useMemo(
    () => JSON.stringify(form) !== JSON.stringify(editable(source)),
    [form, source],
  )

  const onSave = () =>
    run(async () => {
      const latest = normalizeTeacherPreferences(userProfile?.teacherPreferences)
      const { pageBudget, include, ...ai } = form
      const next = {
        ...latest,
        ai: { ...latest.ai, ...ai, include: { ...latest.ai.include, ...include } },
        // The length the Lesson Plan Studio opens on, which is also the one the
        // teacher last used there.
        lessonPlanFormat: pageBudget === latest.lessonPlanFormat.pageBudget
          ? latest.lessonPlanFormat
          : toStoredPreferences(withPageBudget(latest.lessonPlanFormat, pageBudget)),
      }
      await updateProfileFields({ teacherPreferences: next })
      // Unless it was changed again while the save was on its way.
      setForm((now) => (now === form ? editable(normalizeTeacherPreferences(next)) : now))
    })

  return (
    <SettingsDetailShell
      rowId="ai"
      saveBar={{ onSave, saving, saved, error, dirty, disabled: !dirty }}
    >
      <section className="tset-section">
        <h2 className="tset-section__title">Lesson plan length</h2>
        <OptionCards
          label="Lesson plan length"
          value={form.pageBudget}
          onChange={(pageBudget) => setForm((f) => ({ ...f, pageBudget }))}
          options={PAGE_BUDGET_CARDS}
        />
      </section>

      <section className="tset-section">
        <h2 className="tset-section__title">Language</h2>
        <div className="tset-grid">
          <FieldRow label="Teaching language" htmlFor="ai-lang" help="The default medium of instruction for generated lessons.">
            <SelectField
              id="ai-lang"
              value={form.teachingLanguage}
              onChange={(teachingLanguage) => setForm((f) => ({ ...f, teachingLanguage }))}
              options={TEACHING_LANGUAGES}
            />
          </FieldRow>
          <FieldRow label="Preferred English" htmlFor="ai-english" help="Spelling and vocabulary used in generated text.">
            <SelectField
              id="ai-english"
              value={form.preferredEnglish}
              onChange={(preferredEnglish) => setForm((f) => ({ ...f, preferredEnglish }))}
              options={[
                { value: 'british', label: 'British English (Zambian standard)' },
                { value: 'american', label: 'American English' },
              ]}
            />
          </FieldRow>
        </div>
      </section>

      <section className="tset-section">
        <h2 className="tset-section__title">Include in generated content</h2>
        {INCLUDE_META.map((item) => (
          <ToggleRow
            key={item.key}
            title={item.title}
            hint={item.hint}
            checked={form.include[item.key]}
            onChange={(on) =>
              setForm((f) => ({ ...f, include: { ...f.include, [item.key]: on } }))
            }
          />
        ))}
      </section>
    </SettingsDetailShell>
  )
}
