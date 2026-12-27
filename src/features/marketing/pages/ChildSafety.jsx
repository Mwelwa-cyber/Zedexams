import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import Button from '../../../shared/components/Button'
import ContactDialog from '../components/ContactDialog'
import LegalLayout from '../components/LegalLayout'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import { isNativePlatform } from '../../../utils/runtime'

const CONTACT_EMAIL = 'support@zedexams.com'
const CONTACT_EMAIL_HREF = `mailto:${CONTACT_EMAIL}`
const CONTACT_WHATSAPP_HREF = 'https://wa.me/260977740465'

function H2({ children, id }) {
  return (
    <h2 id={id} className="font-display font-black text-xl sm:text-2xl mt-10 mb-3 scroll-mt-24">{children}</h2>
  )
}

function P({ children }) {
  return <p className="leading-relaxed theme-text-muted">{children}</p>
}

function UL({ children }) {
  return <ul className="list-disc pl-6 space-y-2 theme-text-muted leading-relaxed">{children}</ul>
}

/**
 * Child safety standards (the CSAE declaration page).
 *
 * Google Play requires apps with social surfaces used by children to publish
 * child-safety standards, provide an in-app reporting path, and name a point
 * of contact — and to link that published page from the Play Console
 * declaration. This is that page.
 *
 * It is written to be true rather than impressive. Every control it claims is
 * one that exists in the codebase: the guardian consent flow, the in-app
 * reporting path in Settings → Help & support and on this page, and the analytics minimisation
 * for learner accounts. A standards page that
 * promises moderation nobody performs is worse than none, because it is the
 * document a regulator will read back to you.
 */
export default function ChildSafety() {
  const { currentUser, userProfile } = useAuth()
  const [reporting, setReporting] = useState(false)
  const sender = currentUser
    ? { name: userProfile?.displayName, email: currentUser.email, role: userProfile?.role }
    : null
  return (
    <>
      <SeoHelmet
        title="Child safety standards"
        description="ZedExams' standards against child sexual abuse and exploitation, how to report a concern, and how we protect learner data."
        path="/child-safety"
      />
      <LegalLayout title="Child safety standards" lastUpdated="27 December 2026">
        <P>
          ZedExams is a learning platform used by Zambian children. The learner app is
          currently open to Grade 7, so most learners are about 12 or 13 years old. This page sets out our standards for
          keeping them safe, how to report a concern, and who to contact. It applies
          to zedexams.com and our Android app.
        </P>

        <H2 id="zero-tolerance">1. Zero tolerance for child sexual abuse and exploitation</H2>
        <P>
          We prohibit child sexual abuse and exploitation (CSAE) on ZedExams
          absolutely. This includes any content that sexualises a child, any attempt
          to groom, solicit or arrange contact with a child, and any use of the
          platform to distribute or seek such material.
        </P>
        <P>
          Any account found engaging in this is removed permanently and without
          notice, and we report to the Zambia Police Service and to the relevant
          child-protection authorities. We cooperate fully with lawful requests in
          such investigations.
        </P>

        <H2 id="reporting">2. How to report a concern</H2>
        <P>
          If a child is in danger now, contact the police, or call{' '}
          <a className="font-black underline theme-accent-text" href="tel:116">Childline Zambia on 116</a>{' '}
          (free from any network).
        </P>
        <div>
          <Button type="button" variant="primary" className="min-h-[48px]" onClick={() => setReporting(true)}>
            Report a safety concern
          </Button>
        </div>
        <UL>
          <li>
            <strong>Here or in the app</strong> — press the button above, or open{' '}
            <strong>Settings → Help &amp; Support</strong> and tap <strong>Report a safety
            worry</strong>. You do not need an account to use the button. A person reads it.
          </li>
          <li>
            <strong>By email</strong> — write to{' '}
            <a className="underline theme-accent-text" href={CONTACT_EMAIL_HREF}>{CONTACT_EMAIL}</a>{' '}
            with "Child safety" in the subject line.
          </li>
          <li>
            <strong>On WhatsApp</strong> —{' '}
            <a className="underline theme-accent-text" href={CONTACT_WHATSAPP_HREF} target="_blank" rel="noopener noreferrer">
              +260 977 740 465
            </a>. A person reads and answers these messages, not an AI, and it can take
            time. You may get a ready-written message first. If a child is in danger now, call Childline 116 first.
          </li>
        </UL>
        <P>
          Reports that indicate a child may be at risk are prioritised and reviewed
          the same day. Anyone may report — a learner, a parent, a teacher, or someone
          who does not use ZedExams at all.
        </P>
        <H2 id="contact">3. Our point of contact</H2>
        <P>
          Child-safety matters are handled by the ZedExams support team, reachable at{' '}
          <a className="underline theme-accent-text" href={CONTACT_EMAIL_HREF}>{CONTACT_EMAIL}</a>.
          This is the designated contact for law enforcement, child-protection
          organisations, and platform partners.
        </P>

        <H2 id="controls">4. What we do to prevent harm</H2>
        <UL>
          <li>
            <strong>A parent or guardian must approve a learner account.</strong> When
            someone under 18 signs up we ask for a parent or guardian's contact and
            send them a link. {isNativePlatform() ? (
              <>A parent can also approve by paying: in this app Google Play takes the
              payment, and a payment that goes through is recorded as the guardian's
              approval, together with the payment reference. Google Play decides who must
              confirm a payment, so set that in the phone's own Google Play settings.</>
            ) : (
              <>A parent can also approve by paying: on this website a learner pays with a
              parent's mobile money number, and the parent confirming that payment on their
              own phone is recorded as the guardian's approval, together with the payment
              reference and the last four digits of the number. A learner can start a mobile
              money payment, but nothing is charged unless the parent approves the prompt on
              their phone.</>
            )}{' '}
            Until a guardian approves — by link or by payment — the account
            cannot appear on a leaderboard. A payment never overrides a guardian who
            has declined.
          </li>
          <li>
            <strong>A guardian sees what a child is working on, not what they
            typed.</strong> A linked parent or guardian can approve or withdraw
            consent for the account and answer a request to delete it. They do not
            see the child's password, and a learner can send a summary of their own
            results to a parent whenever they choose. If a learner says something suggesting
            they are being hurt, that message is not forwarded to a guardian. A
            person on our team reads it, and we show the helpline above, because
            the adult a child is disclosing may be the adult who is linked.
          </li>
          <li>
            <strong>The child can see who is linked to them, and say no.</strong>{' '}
            Linking is never silent: a guardian is connected only through the
            address the learner gave, and the learner's Guardian screen always lists who is linked, exactly
            what they can see, and a way to report an adult they do not recognise.
            Childline Zambia is one tap away from that screen and needs no
            guardian's permission.
          </li>
          <li>
            <strong>There is no open messaging between users.</strong> ZedExams has no
            direct messaging, no public profiles, and no way for one learner to contact
            another privately. On weekly leaderboards a learner appears only by first
            name and last initial, and a learner can choose to be hidden from
            leaderboards in Settings.
          </li>
          <li>
            <strong>Live races show a nickname only.</strong> Any learner can race
            another learner in their grade on the same quiz questions, after first
            agreeing to a short notice that says what a race is. Each racer appears
            only as a nickname we choose, such as &ldquo;Swift Kudu&rdquo; — never their
            name, photo or school — and there is no chat or voice. Spelling Bee
            challenges work the same way: a learner can challenge a friend using a
            short friend code, or a learner of the same grade we pick, and both appear
            only by nickname, with no messages. A parent or guardian can switch both
            off with <strong>Live challenges</strong> in the Guardian Zone.
          </li>
          <li>
            <strong>There is no AI chat inside ZedExams.</strong> The AI features in the
            app are teacher tools and automatic marking, and neither is a conversation a
            child can enter. No AI answers on our WhatsApp number either.
          </li>
          <li>
            <strong>Learner data is minimised.</strong> We never record a learner's
            screen, never estimate their location, never show them advertising, and
            never share their data for marketing. See our{' '}
            <Link className="underline theme-accent-text" to="/privacy">Privacy Policy</Link>,
            section 4.
          </li>
          <li>
            <strong>Shared questions are reviewed before they reach learners.</strong>{' '}
            Every question a teacher creates or imports into our shared question bank
            is checked automatically for quality and age-appropriateness, and is held
            for a human decision if anything is unclear. We remove any content that
            breaks these standards or the law.
          </li>
        </UL>

        <H2 id="parents">5. For parents, guardians and schools</H2>
        <P>
          You can ask us at any time to show you, correct, or delete everything we
          hold about a child in your care — by email, on WhatsApp, or at{' '}
          <Link className="underline theme-accent-text" to="/delete-account">zedexams.com/delete-account</Link>.
          You do not need an account to make that request. A guardian who approved a
          learner&apos;s account can also sign in at{' '}
          <Link className="underline theme-accent-text" to="/for-guardians">zedexams.com/for-guardians</Link>{' '}
          to withdraw consent or answer a request to delete the account.
        </P>
        <P>
          If you received an approval request from us that you did not expect, the
          link in it lets you deactivate the account immediately.
        </P>

        <H2 id="review">6. Keeping this current</H2>
        <P>
          We review these standards at least once a year, and whenever we add a
          feature that changes how children use the platform. Meaningful changes
          update the date at the top of this page.
        </P>
      </LegalLayout>
      <ContactDialog
        open={reporting}
        onClose={() => setReporting(false)}
        source="child-safety"
        sender={sender}
        title="Report a safety concern"
        messagePlaceholder="Tell us what happened and who may be in danger."
      />
    </>
  )
}
