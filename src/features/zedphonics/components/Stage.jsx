import '../zedphonics.css'
import useStageFit from '../hooks/useStageFit'
import { stageTransform } from '../lib/stageFitCore'
import Scenery from './look/Scenery'
import { StageContext } from './stageContext'

/**
 * The full-window page every child's screen is drawn on. It covers the app's
 * own chrome, turns itself on an upright phone and scales to fit (stageFitCore).
 * `look` is the scenery behind it (sky or peach), and makes its buttons chunky.
 */
export default function Stage({ rails = false, look, label, children }) {
  const [ref, fit] = useStageFit({ rails })
  const size = {
    '--w': `${fit.midW}px`,
    '--h': `${fit.midH}px`,
    width: `${fit.w}px`,
    height: `${fit.h}px`,
    transform: stageTransform(fit),
  }
  return (
    <div className={`zph${look ? ` is-look is-${look}-look` : ''}`}>
      <div ref={ref} className="zph-window" data-turned={fit.up ? 'yes' : 'no'}>
        <StageContext.Provider value={fit}>
          <main className={`zph-page ${fit.wide ? 'is-wide' : 'is-side'}${rails ? ' has-rails' : ''}`} style={size} aria-label={label}>
            {look && <Scenery look={look} />}
            {children}
          </main>
        </StageContext.Provider>
      </div>
    </div>
  )
}
