import { useState } from 'react'
import { useAuth } from '../../../contexts/AuthContext'
import SettingsDetailShell from '../components/SettingsDetailShell'
import FieldRow from '../components/fields/FieldRow'
import PhotoUploadField from '../components/fields/PhotoUploadField'
import { useSettingsSave } from '../lib/useSettingsSave'

// Name, email and photo. The photo saves itself (PhotoUploadField). Phone and
// Biography had boxes here, but nothing in ZedExams used either, so they are not
// asked for; users.teacherProfile.phone/bio keep what was saved.
export default function ProfilePanel() {
  const { userProfile, updateProfileFields } = useAuth()
  const [displayName, setDisplayName] = useState(() => userProfile?.displayName || '')
  const { run, saving, saved, error } = useSettingsSave()

  const name = displayName.trim().slice(0, 100)
  const dirty = displayName !== (userProfile?.displayName || '')

  const onSave = () =>
    run(async () => {
      if (name !== userProfile?.displayName) await updateProfileFields({ displayName: name })
      // Unless it was edited again while the save was on its way.
      setDisplayName((now) => (now === displayName ? name : now))
    })

  return (
    <SettingsDetailShell
      rowId="profile"
      saveBar={{ onSave, saving, saved, error, dirty, disabled: !dirty || !name }}
    >
      <section className="tset-section">
        <h2 className="tset-section__title">Photo</h2>
        <PhotoUploadField />
      </section>

      <section className="tset-section">
        <h2 className="tset-section__title">Personal information</h2>
        <div className="tset-grid">
          <FieldRow label="Full name" htmlFor="pf-name" help={name ? undefined : 'Type your name to save.'}>
            <input
              id="pf-name"
              className="studio-input"
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="e.g. Mahenga Mwelwa"
              maxLength={100}
            />
          </FieldRow>
          <FieldRow label="Email" htmlFor="pf-email" help="Your sign-in email can't be changed here.">
            <input
              id="pf-email"
              className="studio-input"
              type="email"
              value={userProfile?.email || ''}
              disabled
              style={{ opacity: 0.65 }}
            />
          </FieldRow>
        </div>
      </section>
    </SettingsDetailShell>
  )
}
