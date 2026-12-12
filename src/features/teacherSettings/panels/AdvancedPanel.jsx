import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { normalizeTeacherPreferences } from '../../../utils/teacherSettingsCore'
import SettingsDetailShell from '../components/SettingsDetailShell'
import ToggleRow from '../components/fields/ToggleRow'
import { useSettingsSave } from '../lib/useSettingsSave'
import Icon from '../../../shared/components/Icon'
import {
  Settings,
  ChevronRight,
  Save,
  Signal,
  Zap,
  Download,
} from '../../../shared/components/icons'

// Power-user options. "Autosave drafts" is real: it is read through
// useAutosavePreference by useDraftManager (src/hooks/draft), the quiz and
// lesson editors, the register, Visual Studio and the Assessment Paper Studio
// (its device draft AND its library autosave), so one switch governs all of
// them. The other three are presented HONESTLY as coming soon: their toggles
// used to live here, saved to teacherPreferences.advanced, with nothing
// consuming them — a switch that controls nothing is worse than a roadmap. The
// storage shape is kept (teacherSettingsCore normalizer), so wiring each one
// later won't need a migration.
const COMING_SOON = [
  { icon: Signal, title: 'Offline mode', desc: 'Prefer cached content when your connection drops' },
  { icon: Zap, title: 'Performance mode', desc: 'Reduce visual effects on older devices' },
  { icon: Download, title: 'Default download format', desc: 'Always export as PDF, Word, or both' },
]

export default function AdvancedPanel() {
  const { isAdminOnly, userProfile, updateProfileFields } = useAuth()
  const source = normalizeTeacherPreferences(userProfile?.teacherPreferences)
  const [autosave, setAutosave] = useState(source.advanced.autosave)
  const { run, saving, saved, error } = useSettingsSave()

  const dirty = useMemo(
    () => autosave !== source.advanced.autosave,
    [autosave, source.advanced.autosave],
  )

  const onSave = () =>
    run(async () => {
      // Merge into the LATEST stored preferences so saving this one switch can
      // never overwrite the AI / curriculum / lesson-format settings.
      const latest = normalizeTeacherPreferences(userProfile?.teacherPreferences)
      const next = { ...latest, advanced: { ...latest.advanced, autosave } }
      await updateProfileFields({ teacherPreferences: next })
      setAutosave(normalizeTeacherPreferences(next).advanced.autosave)
    })

  return (
    <SettingsDetailShell
      rowId="advanced"
      saveBar={{ onSave, saving, saved, error, dirty, disabled: !dirty }}
    >
      <section className="tset-section">
        <h2 className="tset-section__title">Drafts</h2>
        <ToggleRow
          title="Autosave drafts"
          hint="Keeps what you are typing in a studio saved on this device and in your account, so a refresh or a dropped connection doesn’t cost you your work. Switch off to stop saving drafts."
          checked={autosave}
          onChange={setAutosave}
        />
        <div className="tset-card" style={{ marginTop: 12 }}>
          <Link to="/teacher/drafts" className="tset-row">
            <span className="tset-row__badge tset-row__badge--slate">
              <Icon as={Save} size="sm" />
            </span>
            <span className="tset-row__text">
              <p className="tset-row__title">Saved drafts</p>
              <p className="tset-row__desc">Find and resume work you haven’t finished</p>
            </span>
            <ChevronRight size={16} className="tset-row__chevron" />
          </Link>
        </div>
      </section>

      <section className="tset-group">
        <p className="teacher-dashboard-eyebrow">Coming soon</p>
        <div className="tset-card">
          {COMING_SOON.map((item) => (
            <div key={item.title} className="tset-row tset-row--static">
              <span className="tset-row__badge tset-row__badge--slate">
                <Icon as={item.icon} size="sm" />
              </span>
              <span className="tset-row__text">
                <p className="tset-row__title" style={{ color: 'var(--zt-text-muted)' }}>{item.title}</p>
                <p className="tset-row__desc">{item.desc}</p>
              </span>
              <span className="tset-row__soon">Soon</span>
            </div>
          ))}
        </div>
      </section>

      {isAdminOnly && (
        <section className="tset-card" style={{ marginBottom: 16 }}>
          <Link to="/admin" className="tset-row">
            <span className="tset-row__badge tset-row__badge--slate">
              <Icon as={Settings} size="sm" />
            </span>
            <span className="tset-row__text">
              <p className="tset-row__title">Developer options</p>
              <p className="tset-row__desc">Platform administration, logs and agent operations</p>
            </span>
            <ChevronRight size={16} className="tset-row__chevron" />
          </Link>
        </section>
      )}
    </SettingsDetailShell>
  )
}
