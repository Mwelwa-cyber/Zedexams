// Parent / Guardian panel, in the order a learner needs it: is my account
// approved and how do I ask again (the shared GuardianConsentBanner, which
// holds all of that logic), who is linked, any request waiting for an answer,
// then contact details for the parent/guardian (autosaved to
// learnerSettings.parent; saving them messages nobody). There is no longer a way to MAKE a code here or to share a progress link:
// a parent hears about results because the learner sends them on WhatsApp
// (ShareWithParent), and a parent pays with their own mobile-money number.
// FamilyCodePanel stays WITHOUT its "create a code" controls: a code already
// out there can still be redeemed, and the pending link it leaves is answered
// only here.

import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { resolveLearnerAccess } from '../../../utils/guardianConsent'
import { useSettingsSave } from '../components/SaveContext'
import { Panel, Section, Field, TextInput, SelectField, LinkRow, Btn } from '../components/ui'
import { ShieldCheck } from '../../../shared/components/icons'
import { GuardianConsentBanner } from '../../auth'
import { FamilyCodePanel, GuardianLinkPanel } from '../../parentPortal'
import { normalizeParentContact, RELATIONSHIP_OPTIONS } from '../lib/learnerPrefs'

// Headerless body — composed by MyAccountPanel; default keeps the Panel wrapper.
export function ParentBody() {
  const { userProfile } = useAuth()
  const navigate = useNavigate()
  const approved = resolveLearnerAccess(userProfile).reason === 'guardian-approved'
  const { commit, profile, readProfile, revision } = useSettingsSave()

  const pc = normalizeParentContact(profile?.learnerSettings?.parent)

  const [form, setForm] = useState({ name: '', phone: '', email: '' })
  // Four optional boxes, folded away: nothing on this page waits for them.
  const [detailsOpen, setDetailsOpen] = useState(false)
  // Goes up when the learner answers a request in the second panel, so the
  // first reads the links again and names the grown-up they just said yes to.
  const [linksRead, setLinksRead] = useState(0)
  const savedDetails = [pc.name, pc.phone, pc.email].filter(Boolean).join(' · ')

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
      {/* Draws nothing for an approved or adult account. The email typed below
          fills its box; nothing is sent until the learner taps. */}
      <GuardianConsentBanner initialContact={form.email} />

      {approved && (
        <Section title="Your account is approved">
          <div className="lset-linklist">
            <LinkRow
              icon={ShieldCheck}
              title="Guardian Zone"
              hint="For your grown-up: your progress, and what you can use"
              onClick={() => navigate('/guardian')}
            />
          </div>
        </Section>
      )}

      {/* Both panels carry their own heading and card. The first names every
          linked grown-up, so the second does not list them again: it shows
          only when there is a request to answer or an old code to turn off. */}
      <div className="lset-slot"><GuardianLinkPanel key={linksRead} approved={approved} /></div>
      <div className="lset-slot">
        <FamilyCodePanel allowNewCode={false} hideLinked onLinksChanged={() => setLinksRead((n) => n + 1)} />
      </div>

      <Section title="Parent details" hint="So we can reach them if you need help. Filling this in does not send them a message.">
        {!detailsOpen && (
          <>
            {savedDetails && <p className="lset-saved-details">{savedDetails}</p>}
            <Btn variant="ghost" onClick={() => setDetailsOpen(true)}>
              {savedDetails ? 'Change their details' : 'Add their details'}
            </Btn>
          </>
        )}
        {detailsOpen && (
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
        )}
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
