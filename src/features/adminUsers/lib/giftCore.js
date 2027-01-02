/**
 * The Gift window on a teacher's page: what each studio's row says. No Firebase.
 */
import { GIFT_STUDIOS, giftsLeft } from '../../../engines/payment-engine/teacherGifts'
import { allowanceFor, livePlanLabel } from '../../../engines/payment-engine/teacherPlans'
import { capitalizeFirst } from '../../../engines/payment-engine/featureWords'

/**
 * @param {object} person    the teacher's profile
 * @param {object|null|undefined} meter  this month's counts; null = nothing made,
 *   undefined = not known (still loading, or it could not be read)
 * @returns {{ tool: string, name: string, line: string }[]}
 */
export function giftRows(person, meter) {
  const { limits, total } = allowanceFor(person)
  const plan = livePlanLabel(person)
  return GIFT_STUDIOS.map(({ tool, many }) => {
    const cap = Number(limits[tool] || 0)
    const used = Number(meter?.counters?.[tool] || 0)
    const gifted = giftsLeft(person, tool)
    const has = cap > 0 ? `${cap} ${total ? 'in' : 'a month on'} ${plan}` : `None on ${plan}`
    return {
      tool,
      name: capitalizeFirst(many),
      line: [
        has,
        meter !== undefined && (cap > 0 || used > 0) && `${used || 'none'} used`,
        gifted > 0 && `${gifted} gifted and not used`,
      ].filter(Boolean).join(', '),
    }
  })
}
