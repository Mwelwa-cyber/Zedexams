// Parent / Guardian panel — contact details for the parent/guardian (autosaved
// to learnerSettings.parent) and who is linked to the account. There is no
// longer a way to MAKE a code here or to share a progress link:
// a parent hears about results because the learner sends them on WhatsApp
// (ShareWithParent), and a parent pays with their own mobile-money number.
// FamilyCodePanel stays WITHOUT its "create a code" controls: a code already
// out there can still be redeemed, and the pending link it leaves is answered
// only here.

import { useEffect, useState } from 'react'
import { useAuth } from '../../../contexts/AuthContext'
import { useSettingsSave } from '../components/SaveContext'
import { Panel, Section, Field, TextInput, SelectField, Note } from '../components/ui'
import { FamilyCodePanel, GuardianLinkPanel } from '../../parentPortal'
import { normalizeParentContact, RELATIONSHIP_OPTIONS } from '../lib/learnerPrefs'

// Headerless body — composed by MyAccountPanel; default keeps the Panel wrapper.
export function ParentBody() {
  const { userProfile } = useAuth()
  const { commit, profile, readProfile, revision } = useSettingsSave()

  const pc = normalizeParentContact(profile?.learnerSettings?.parent)

  const [form, setForm] = useState({ name: '', phone: '', email: '' })

  // Seed the free-text fields once the profile arrives (keyed on uid so our own
  // save round-trips don't clobber in-progress typing) and again after an Undo.
  useEffect(() => {
    if (!userProfile) return
    const seed = normalizeParentContact(readProfile().learnerSettings?.parent)
    setForm({ name: seed.name, phone: seed.phone, email: seed.email })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userProfile?.id, userProfile?.uid, revision])

  // Commit the whole normalized object so what we write reads back unchanged.
  const setField = (key, value) => {
    setForm((f) => ({ ...f, [key]: value }))
    const current = normalizeParentContact(readProfile().learnerSettings?.parent)
    commit({ 'learnerSettings.parent': { ...current, [key]: value } })
  }

  const setRelationship = (value) => {
    const current = normalizeParentContact(readProfile().learnerSettings?.parent)
    commit({ 'learnerSettings.parent': { ...current, relationship: value } })
  }

  return (
    <>
      <Section title="Parent details" hint="Who should we reach if you need help — or to share your progress.">
        <div className="lset-grid">
          <Field label="Parent / guardian name" htmlFor="lset-parent-name">
            <TextInput
              id="lset-parent-name"
              value={form.name}
              onChange={(v) => setField('name', v)}
              placeholder="e.g. Mrs. Banda"
              autoComplete="name"
            />
          </Field>
          <SelectField
            label="Relationship"
            value={pc.relationship}
            onChange={setRelationship}
            options={RELATIONSHIP_OPTIONS}
          />
          <Field label="Parent phone" hint="Mobile number (optional)" htmlFor="lset-parent-phone">
            <TextInput
              id="lset-parent-phone"
              type="tel"
              value={form.phone}
              onChange={(v) => setField('phone', v)}
              placeholder="e.g. 0977 123456"
              autoComplete="tel"
            />
          </Field>
          <Field label="Parent email" hint="So we can reach them about your account (optional)" htmlFor="lset-parent-email">
            <TextInput
              id="lset-parent-email"
              type="email"
              value={form.email}
              onChange={(v) => setField('email', v)}
              placeholder="e.g. parent@example.com"
              autoComplete="email"
            />
          </Field>
        </div>
        <Note>These details help us reach your parent or guardian about your account.</Note>
      </Section>

      {/* Who is linked comes FIRST, above the code that creates a link.
          A child arriving at this screen because somebody typed their code
          needs to answer that before they are offered another one — and
          the ordering is also the honest one: what is true about your
          account now, then the thing that would change it. */}
      <Section title="Your grown-ups" hint="Who is linked to your account, and exactly what they can see.">
        <GuardianLinkPanel />
      </Section>

      <Section title="Requests from a parent" hint="If someone asks to be your guardian, you say yes or no here.">
        <FamilyCodePanel allowNewCode={false} />
      </Section>
    </>
  )
}

export default function ParentPanel({ section }) {
  return (
    <Panel section={section}>
      <ParentBody />
    </Panel>
  )
}
