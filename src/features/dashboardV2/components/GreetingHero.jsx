import { FileText, Moon, Sun, Sunset } from 'lucide-react'
import CopperButton from './CopperButton'
import useGlassTile from '../../../hooks/useGlassTile'
import '../../../shared/components/glassSurface.css'
// Same 3D study-desk illustration the legacy hero used — brand teal, so it
// blends straight into this hero's gradient.
import heroDesk from '../../../assets/teacher/hero-desk.webp'

const PART_ICON = { morning: Sun, afternoon: Sun, evening: Moon }

/**
 * lastOpened: { title, type, grade, ago, to } | null — null renders a
 * start-your-first-document inset. While `loading`, a grey block stands in for
 * both: a teacher with fifty plans must not be asked to make a first one.
 */
export default function GreetingHero({ greeting, lastOpened, loading = false, ctaState = 'default', onContinue }) {
  const PartIcon = PART_ICON[greeting.part] || Sunset
  // Dark-glass press feedback for the inset; specular/sheen stay off — the
  // hero supports the workspace tiles, it doesn't compete with them.
  const insetRef = useGlassTile({ specular: false, sheen: false })

  // The whole row acts as a convenience tap target for the same action as
  // its CTA. The CopperButton remains the accessible control; clicks that
  // originate on it are left alone so the action never fires twice.
  const onInsetClick = (e) => {
    if (loading || e.target.closest('button')) return
    onContinue?.()
  }

  return (
    <section className="tdv2-hero" aria-label="Greeting" data-tour="hero">
      <img className="tdv2-hero-art" src={heroDesk} alt="" aria-hidden="true" />
      <div>
        <span className="tdv2-hero-eyebrow">
          <span className="tdv2-hero-sun" aria-hidden="true">
            <PartIcon size={17} strokeWidth={2} />
          </span>
          {greeting.label},
        </span>
        <h1>
          {greeting.name}
          <span className="tdv2-hero-wave" aria-hidden="true">👋</span>
        </h1>
        <p className="tdv2-hero-sub">Here’s what’s happening with your teaching.</p>
      </div>

      <div className="tdv2-hero-inset glass-dark-inset" ref={insetRef} onClick={onInsetClick}>
        <span className="tdv2-hero-inset-icon" aria-hidden="true">
          <FileText size={22} strokeWidth={2} />
        </span>
        {loading ? (
          <span className="tdv2-hero-inset-loading" role="status">
            <span className="sr-only">Loading your last document…</span>
            <span aria-hidden="true" />
            <span aria-hidden="true" />
          </span>
        ) : lastOpened ? (
          <>
            <span style={{ minWidth: 0, flex: 1 }}>
              <span className="tdv2-hero-inset-label">Your last document</span>
              <span className="tdv2-hero-inset-title">{lastOpened.title}</span>
              <span className="tdv2-hero-inset-meta">
                {[
                  lastOpened.type,
                  lastOpened.grade,
                  lastOpened.ago ? `Saved ${lastOpened.ago}` : '',
                ].filter(Boolean).join(' · ')}
              </span>
            </span>
            <CopperButton state={ctaState} onClick={onContinue}>
              Open
            </CopperButton>
          </>
        ) : (
          <>
            <span style={{ minWidth: 0, flex: 1 }}>
              <span className="tdv2-hero-inset-label">Get started</span>
              <span className="tdv2-hero-inset-title">Make your first document</span>
              <span className="tdv2-hero-inset-meta">Plan a lesson in a few minutes</span>
            </span>
            <CopperButton state={ctaState} onClick={onContinue}>
              Start planning
            </CopperButton>
          </>
        )}
      </div>
    </section>
  )
}
