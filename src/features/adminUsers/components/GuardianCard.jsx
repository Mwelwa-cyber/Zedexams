import Card from '../../../shared/components/Card'
import { guardianSummary } from '../lib/guardianCore'

const TONE = { ok: 'text-success', wait: 'text-warning', bad: 'text-danger' }

/** Who answers for this child, and what they said. Never shown in a list. */
export default function GuardianCard({ profile }) {
  const g = guardianSummary(profile)
  if (!g) return null
  return (
    <Card variant="flat" size="md" data-testid="guardian-card">
      <h3 className="font-black theme-text">Parent or guardian</h3>
      <p className={`mt-1 text-sm font-bold ${TONE[g.tone]}`}>{g.state}</p>
      {g.rows.length > 0 && (
        <dl className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
          {g.rows.map((r) => (
            <div key={r.label} className="min-w-0">
              <dt className="text-xs theme-text-muted">{r.label}</dt>
              <dd className="font-bold theme-text break-words">
                {r.href ? <a href={r.href} className="underline underline-offset-2">{r.value}</a> : r.value}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </Card>
  )
}
