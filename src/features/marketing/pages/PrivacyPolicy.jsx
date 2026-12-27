import { Link } from 'react-router-dom'
import LegalLayout from '../components/LegalLayout'
import SeoHelmet from '../../../shared/components/SeoHelmet'

const CONTACT_WHATSAPP_HREF = 'https://wa.me/260977740465'
const CONTACT_EMAIL = 'support@zedexams.com'
const CONTACT_EMAIL_HREF = `mailto:${CONTACT_EMAIL}`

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

export default function PrivacyPolicy() {
  return (
    <>
      <SeoHelmet
        title="Privacy Policy"
        description="How ZedExams collects, uses and protects learner, teacher and school data, including children's-data handling under the Zambia Data Protection Act."
        path="/privacy"
      />
      <LegalLayout title="Privacy Policy" lastUpdated="27 December 2026">
      <P>
        ZedExams ("we", "us", "our") provides an online learning platform for Zambian
        upper-primary learners (Grades 4–7, currently open to Grade 7 while the other
        grades are prepared), their teachers, and schools. This Privacy Policy explains what
        information we collect, how we use it, who we share it with, and the choices you
        have. It applies to <strong>zedexams.com</strong> and any associated mobile or
        desktop apps.
      </P>

      <H2>1. Who we are</H2>
      <P>
        ZedExams is operated from Zambia. If you have any questions about this policy or
        about your data, you can reach us by email at{' '}
        <a className="underline theme-accent-text" href={CONTACT_EMAIL_HREF}>
          {CONTACT_EMAIL}
        </a>
        , on WhatsApp at{' '}
        <a className="underline theme-accent-text" href={CONTACT_WHATSAPP_HREF} target="_blank" rel="noopener noreferrer">
          +260 977 740 465
        </a>
        , or via the contact form on our home page.
      </P>

      <H2>2. Information we collect</H2>
      <P>We collect only what we need to run the service:</P>
      <UL>
        <li>
          <strong>Account information</strong> — your name, email address, role
          (learner / teacher / admin), grade (for learners), and school name. If you choose
          to, a profile photo, and for teachers a school logo for their papers.
        </li>
        <li>
          <strong>Authentication data</strong> — your password is handled by Firebase
          Authentication; we never see or store it directly.
        </li>
        <li>
          <strong>Usage data</strong> — quiz and exam attempts, scores, lesson views,
          generation history, badges, streaks and points, spelling progress, and similar
          activity needed to show your progress. If a learner uses the study tools, we also
          keep their study timetable, their study goals, and a record of their Focus room
          study sessions (subject, topic and minutes).
        </li>
        <li>
          <strong>Leaderboards and challenges</strong> — on the weekly leaderboards a
          learner appears by first name and last initial (for example &ldquo;Chanda M.&rdquo;) to
          other signed-in users. A learner can choose to be hidden from leaderboards in
          Settings. In Spelling Bee challenges, players are shown only by a race nickname,
          and a friend is found by a short friend code.
        </li>
        <li>
          <strong>Class registers kept by teachers</strong> — a teacher can keep a class
          list and register in ZedExams: learners&apos; names and any details the teacher
          adds, such as gender, date of birth, a parent&apos;s phone number, marks and
          attendance. If a teacher uploads a photo of a class list, it is sent to our AI
          provider to read the names.
        </li>
        <li>
          <strong>Reports and messages you send us</strong> — what you write when you use
          the contact form, Report a problem, the suggestion box, or Report a mistake on a quiz
          question. Our AI provider reads contact form messages and suggestions to sort them
          and to suggest an answer, and a person decides what to send. When the words of a
          message say that a child may be in danger, the AI is not used and a person reads it.
        </li>
        <li>
          <strong>WhatsApp chats</strong> — if you write to our WhatsApp number, a person reads
          and answers. We do not give these chats to an AI. You may first get a ready-written
          answer that is sent by itself. We see your number, your WhatsApp name and your
          messages. When a parent or teacher gets a ready-written answer, we keep the question
          and the answer for 30 days so that our team can check them. The ready-written
          answers do not save what a learner writes, unless the words say that a child may be in
          danger: then a person reads them.
        </li>
        <li>
          <strong>Newsletter</strong> — if you ask for our newsletter, we keep your email
          address so we can send it. Every newsletter has a link to stop it.
        </li>
        <li>
          <strong>Visit counter — always on.</strong> When someone opens a page we save which
          page it was, the kind of device and browser, and the site they came from. We do not
          save a name or an account with it. For people who are not learners we may also save
          the country. Each visit is kept for 90 days; after that only the daily totals stay.
        </li>
        <li>
          <strong>Guardian contact and consent records</strong> — for learners under 18,
          a parent or guardian's email address or WhatsApp number so they can approve the
          account, plus a record of that approval (when the link was used, and the device
          it was used from). We use this contact <strong>only</strong> to ask for and
          record that approval, for account safety and the parental rights described in
          section 4, and to send emails about the learner&apos;s account: a welcome note,
          study reminders that can mention what the learner has been working on, and a
          notice before a paid plan ends. Welcome and reminder emails have a link to stop
          them. We do not share the guardian&apos;s contact with anyone for marketing.
        </li>
        <li>
          <strong>Date of birth — learner accounts only.</strong> Asked once at sign-up,
          so we can set up an age-appropriate experience and know whether an account needs
          a guardian&apos;s approval. We store the date, not a photograph or a document.
          {' '}
          <strong>Teacher accounts are not asked for a date of birth at all</strong>
          {' '}— they simply confirm that they are 18 or older, and we record that
          confirmation as a yes/no answer rather than as a date.
        </li>
        <li>
          <strong>Device & technical data</strong> — basic browser / device information,
          IP address (for abuse prevention), and crash and error reports describing what
          went wrong so we can fix bugs. If you allow notifications, a notification token
          for your device. On Android, crash reports from the app itself, which can include
          the screens visited just before the crash.
        </li>
        <li>
          <strong>Kept only on your device</strong> — Android home screen widgets and study
          reminder alarms, and settings such as your background, menu colour and the running Focus room timer,
          are stored on your own phone or browser and are not sent to us.
        </li>
        <li>
          <strong>Product analytics — optional, and off until you opt in.</strong> If you
          turn analytics on (at{' '}
          <Link className="underline theme-accent-text" to="/preferences">zedexams.com/preferences</Link>),
          we use <strong>PostHog</strong> to collect usage events — which pages and
          features are used — along with device and browser information and an{' '}
          <strong>approximate, city-level location estimated from your IP address</strong>.
          Analytics profiles are identified by a random account identifier and your role,
          never by your name or email. For teacher and admin accounts, PostHog may also
          record a <strong>replay of how you interact with our screens</strong> so we can
          find and fix usability problems; anything typed into a form is masked out of
          those recordings, and they are deleted after 30 days. Learner accounts are
          treated differently — see section 4.
        </li>
      </UL>
      <P>
        We do <strong>not</strong> ask for your physical address, NRC or other government ID
        number, or financial information. If you use a paid feature, payment is handled by
        the payment provider (see section 5) and we only receive confirmation of the
        transaction — never your full payment details.
      </P>

      <H2>3. How we use your information</H2>
      <UL>
        <li>To create and secure your account, and to keep you signed in.</li>
        <li>To provide the learning content and AI tools you request.</li>
        <li>To show your progress, badges, leaderboards, and history.</li>
        <li>To prevent platform abuse.</li>
        <li>To answer your questions when you contact us.</li>
        <li>To improve the platform — fix bugs, monitor performance, and decide what to build next.</li>
      </UL>
      <P>
        We do <strong>not</strong> sell your personal information, and we do <strong>not</strong>{' '}
        use it to send unsolicited advertising.
      </P>
      <P>
        <strong>Lesson plans teachers save</strong> are also copied into our Template Bank,
        where other signed-in teachers can find and copy them. The copy leaves out the
        teacher&apos;s name, the school, the class and register numbers, the evaluation, and
        the remedial and extension work. It also leaves out any sentence where we find the
        teacher&apos;s name, the school&apos;s name, an email address or a phone number. We
        cannot always recognise a learner&apos;s name, so please do not type one in a lesson
        plan. A teacher can turn sharing off in <strong>Settings → Advanced</strong>, and the
        copies already shared are then taken down. If a plan or an account is deleted while
        sharing is on, its copy stays, so turn sharing off first.
      </P>

      <H2>4. Children's privacy</H2>
      <P>
        ZedExams is designed for Zambian upper-primary learners in Grades 4–7. The learner
        app is currently open to Grade 7, and most Grade 7 learners are 12 or 13 years old. If you
        are a learner under 18, please use ZedExams with the awareness of your parent,
        guardian, or teacher. We rely on schools and parents/guardians to confirm that a
        learner is permitted to create an account.
      </P>
      <P>
        When someone under 18 signs up, we ask for a parent or guardian&apos;s contact
        details and send them a link to approve the account. Until they approve it, the
        account runs in a limited mode: the learner can use the free notes, past papers,
        quizzes and games, but cannot appear on a leaderboard or start the free trial. A payment a parent confirms on their own phone also
        counts as their approval (see &ldquo;Payment providers&rdquo; below). The guardian&apos;s link also lets them refuse and have the account
        removed.
      </P>
      <P>
        We collect only what the service needs, and we hold learner data to a stricter
        standard than the rest of the platform:
      </P>
      <UL>
        <li>
          Learner accounts are <strong>excluded from session replay</strong>. We never
          record a learner's screen — not for product analytics, and not as part of an
          error report.
        </li>
        <li>
          Learner accounts are <strong>never identified to our analytics provider</strong>{' '}
          and their location is not estimated from their IP address. What remains is
          anonymous usage counts that cannot be traced back to an individual learner.
        </li>
        <li>
          We never show advertising to learners, and we never share learner data for
          marketing.
        </li>
        <li>
          The same protections apply to parent and guardian accounts.
        </li>
        <li>
          There is no AI chat inside ZedExams. The AI features in the app are teacher tools
          and automatic marking, which act on schoolwork and not on a conversation.
          No AI answers on our WhatsApp number.
        </li>
        <li>
          A learner can report a concern from <strong>Settings → Help &amp; Support →
          Report a safety worry</strong>, and reports about a child&apos;s safety are reviewed
          the same day. See our{' '}
          <Link className="underline theme-accent-text" to="/child-safety">child safety standards</Link>.
        </li>
      </UL>
      <P>
        If you are a parent, guardian, or school administrator and you would like to review,
        correct, or delete a learner's data, contact us using the WhatsApp number above and
        we will action your request promptly. A guardian who approved a learner&apos;s account
        can also sign in at{' '}
        <Link className="underline theme-accent-text" to="/for-guardians">zedexams.com/for-guardians</Link>{' '}
        to withdraw their consent or answer a request to delete the account.
      </P>

      <H2>5. Service providers we share data with</H2>
      <P>
        We use a small set of trusted third-party services to run ZedExams. They process
        your data on our behalf, under contracts that require them to keep it confidential:
      </P>
      <UL>
        <li>
          <strong>Google Firebase</strong> — Authentication, Firestore database, Cloud
          Storage, Cloud Functions, Hosting and, on Android, Crashlytics crash reports. App
          Check (reCAPTCHA Enterprise on the web, Play Integrity on Android) helps block
          abuse. Data is stored in Google data centres.
        </li>
        <li>
          <strong>AI providers</strong> — when you use an AI feature (the teacher
          generators, answer explanations, or short-answer marking) or write to us (see section 2),
          your words are sent to the AI model provider (currently Anthropic Claude, OpenAI
          and/or Google Gemini) so they can generate a response. They process the prompts as a
          processor only and do not use them to train their models for other customers.
        </li>
        <li>
          <strong>PostHog, Inc.</strong> — optional product analytics, session replay, and
          error tracking, and only if you opt in. Data is processed on PostHog's servers.
        </li>
        <li>
          <strong>Sentry</strong> — crash and error reporting (technical details of the
          error, plus device information) so we can diagnose faults. For teacher and admin
          accounts only, an error report may include a masked replay of the moments before
          the fault; learner and parent sessions are reported without any recording.
        </li>
        <li>
          <strong>Payment providers</strong> — when you pay for a subscription or top-up we
          share the details needed to complete the transaction with the provider you choose:
          MTN MoMo, Airtel Money, Zamtel Money, Lenco (mobile money), or Google
          Play Billing for purchases made through the Android app. They handle your payment
          credentials; we never see or store them. On the website, a learner under 18 pays
          with a parent's mobile money number: that number is kept on the payment record, and
          the last four digits and the payment reference are stored as the record of the
          parent's approval of the account. In the Android app, purchases go through Google
          Play.
        </li>
        <li>
          <strong>Text-to-speech</strong> — ElevenLabs and Google Cloud Text-to-Speech turn
          lesson and question text into spoken audio.
        </li>
        <li>
          <strong>Email and WhatsApp</strong> — our emails are sent through our email host
          (Namecheap Private Email), and WhatsApp messages through Meta&apos;s WhatsApp
          Business service.
        </li>
      </UL>
      <P>
        We may also disclose information if required by Zambian law, by a court order, or
        to protect the safety of our users.
      </P>

      <H2>6. How long we keep your data</H2>
      <UL>
        <li>Account data is kept while your account is active.</li>
        <li>Quiz/exam attempts and progress are kept while your account is active so you can see your history.</li>
        <li>
          Records of what our AI tools made, WhatsApp chats with a person and messages you ask us
          to pass to a person do not have an end date yet. You can ask us to delete yours at any
          time.
        </li>
        <li>
          Questions to our WhatsApp number that got a ready-written answer are deleted after 30
          days. A copy can stay in our backups for a while longer.
        </li>
        <li>Each page visit is kept for 90 days, then only daily totals stay.</li>
        <li>If you opted in to analytics, events are retained by PostHog according to our project settings, and any session replay is automatically deleted after 30 days.</li>
        <li>If you delete your account, we delete or anonymise your personal data within a reasonable period, unless we are required to keep something for legal or accounting reasons.</li>
      </UL>

      <H2 id="delete-account">7. Deleting your account and data</H2>
      <P>
        You can permanently delete your ZedExams account and personal data at any time.
        There are three ways to do this:
      </P>
      <UL>
        <li>
          <strong>In the app or on the web</strong> — sign in and go to Settings. A{' '}
          <strong>teacher</strong> goes to <strong>Settings → Security</strong>, chooses{' '}
          <strong>Delete my account</strong>, confirms with their password or Google sign-in
          and chooses <strong>Yes, permanently delete</strong>; the account and data are
          removed immediately and they are signed out. A <strong>learner</strong> goes to{' '}
          <strong>Settings → Delete account</strong> and chooses{' '}
          <strong>Ask to delete my account</strong>. For a learner under 18, a linked parent or
          guardian is asked first (our team handles it if none is linked). The learner&apos;s
          account is then deleted after 30 days and can be cancelled in the app until then.
        </li>
        <li>
          <strong>On the web, without signing in</strong> — visit{' '}
          <Link className="underline theme-accent-text" to="/delete-account">zedexams.com/delete-account</Link>{' '}
          and submit a deletion request. We verify your identity and action the request
          within 7 days.
        </li>
        <li>
          <strong>By message</strong> — email us at{' '}
          <a className="underline theme-accent-text" href={CONTACT_EMAIL_HREF}>{CONTACT_EMAIL}</a>{' '}
          or message us on WhatsApp and we will delete your account for you after verifying
          your identity.
        </li>
      </UL>
      <P>
        Deleting your account removes your profile (name, email, phone), quiz and exam results
        and history, saved and generated content, notifications, referral
        records, and subscription records. If you opted in to analytics, we also delete your
        PostHog profile and its associated events. We may retain a limited amount of data
        where the law or our accounting obligations require it (for example, payment/invoice
        records kept for the statutory period); any such data is no longer linked to your
        profile. A teacher account is deleted straight away and this cannot be undone. A
        learner account can be cancelled in the app during its 30 days; once it is deleted,
        this cannot be undone.
      </P>

      <H2>8. Your rights</H2>
      <P>You can:</P>
      <UL>
        <li>Access and update most of your information from your profile page.</li>
        <li>Request a copy of your data.</li>
        <li>Ask us to correct information that's wrong.</li>
        <li>Ask us to delete your account and personal data.</li>
        <li>Object to certain uses of your data.</li>
      </UL>
      <P>
        To exercise any of these rights, contact us by email at{' '}
        <a className="underline theme-accent-text" href={CONTACT_EMAIL_HREF}>
          {CONTACT_EMAIL}
        </a>
        , on WhatsApp at{' '}
        <a className="underline theme-accent-text" href={CONTACT_WHATSAPP_HREF} target="_blank" rel="noopener noreferrer">
          +260 977 740 465
        </a>
        , or via the contact form. We may need to verify your identity before we act on a request.
      </P>

      <H2>9. Security</H2>
      <P>
        We use industry-standard security measures: TLS in transit, Firebase security
        rules to enforce access controls, hashed passwords (handled by Firebase), and
        regular reviews of who can access production data. No system is perfectly secure
        — please choose a strong password and don't share it.
      </P>

      <H2>10. Cookies & local storage</H2>
      <P>
        We use cookies and your browser's local storage for essentials — keeping you
        signed in, remembering your theme preference, and storing draft work so you don't
        lose it on a refresh. We don't use third-party advertising trackers.
      </P>
      <P>
        Separately, we ask for your consent to use a product-analytics tool (PostHog) that
        helps us see which lessons and features help most — see section 2 for exactly what
        it collects. It is <strong>off until you opt in</strong>, we never use it for
        advertising, and you can turn it on or off at any time — without signing in — on our{' '}
        <Link className="underline theme-accent-text" to="/preferences">privacy preferences</Link>{' '}
        page. We use no third-party advertising trackers.
      </P>

      <H2>11. Changes to this policy</H2>
      <P>
        If we make a meaningful change to this policy, we'll update the "Last updated" date
        at the top and, where appropriate, notify you in the app or by email.
      </P>
    </LegalLayout>
    </>
  )
}
