import { Lock } from 'lucide-react'

/** Marks a tool the Free plan opens as a sample. Its link says so in words. */
export default function ProTag() {
  return (
    <span className="tws-pill kind-pro" aria-hidden="true">
      <Lock size={11} strokeWidth={2.4} />
      Pro
    </span>
  )
}
