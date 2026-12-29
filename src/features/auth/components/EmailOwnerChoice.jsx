/**
 * EmailOwnerChoice: "Whose email is this?", asked of a learner under 18.
 *
 * Most learners here sign up with a parent's address, because there is no
 * other. That parent used to get two emails, and the child was refused when
 * they typed the same address as their grown-up's. A grown-up's address now
 * gets one message that does both (functions/guardianConsent).
 *
 * Neutral on purpose: nothing is picked for them, and nothing here says one
 * answer is quicker. The answer decides who is asked for consent, so a hint
 * towards either would be a hint towards a wrong record.
 *
 * Shown at sign-up and in Settings (GuardianConsentBanner), so its colours are
 * the learner pages' own where those are set and the sign-up page's otherwise.
 */
export const EMAIL_OWNER = Object.freeze({ LEARNER: 'learner', GUARDIAN: 'guardian' })

const CHOICES = [
  { value: EMAIL_OWNER.LEARNER, label: 'Mine' },
  { value: EMAIL_OWNER.GUARDIAN, label: 'My parent’s or guardian’s' },
]

const INK = 'text-[color:var(--lhx-ink,var(--text))]'

export default function EmailOwnerChoice({ value, onChange, error, legend = 'Whose email is this?' }) {
  return (
    <fieldset aria-describedby={error ? 'emailOwner-error' : 'emailOwner-hint'} className="m-0 border-0 p-0">
      <legend className={`mb-1.5 block break-words text-[15px] font-medium ${INK}`}>{legend}</legend>
      <div className="grid gap-2">
        {CHOICES.map((choice) => (
          <label
            key={choice.value}
            className={`flex min-h-[48px] cursor-pointer items-center gap-2.5 rounded-[10px] border px-3 py-2.5 text-[15px] ${INK} ${
              value === choice.value ? 'border-[var(--accent)] bg-[color:var(--accent-bg)]' : 'border-[color:var(--input-border)] bg-[color:var(--lhx-card,var(--input-bg))]'
            }`}
          >
            <input
              type="radio"
              name="emailOwner"
              value={choice.value}
              checked={value === choice.value}
              onChange={() => onChange(choice.value)}
              className="h-[18px] w-[18px] flex-shrink-0 accent-[var(--accent)]"
            />
            {choice.label}
          </label>
        ))}
      </div>
      {error
        ? <p id="emailOwner-error" role="alert" className="text-red-600 text-[13px] mt-1">{error}</p>
        : <p id="emailOwner-hint" className="text-[13px] text-[color:var(--lhx-muted,var(--text-muted))] mt-1 leading-[1.45]">Pick the person who opens this inbox.</p>}
    </fieldset>
  )
}
