import { Lock } from '../../../shared/components/icons'

export default function ProTag({ plan = 'Pro' }) {
  return <span className="tbk-tag"><Lock size={12} aria-hidden="true" />{plan}</span>
}
