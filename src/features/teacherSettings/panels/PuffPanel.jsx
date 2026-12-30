import { Link, Navigate } from 'react-router-dom'
import SettingsDetailShell from '../components/SettingsDetailShell'
import ToggleRow from '../components/fields/ToggleRow'
import { setPuffPref, usePuffAvailable, usePuffPrefs } from '../../puffGuide'

/** The two switches for Puff's guide, kept on this device, and the way to see it again. */
export default function PuffPanel() {
  const available = usePuffAvailable()
  const { on, aloud } = usePuffPrefs()
  if (!available) return <Navigate to="/settings" replace />
  return (
    <SettingsDetailShell rowId="puff">
      <section className="tset-section">
        <h2 className="tset-section__title">Puff</h2>
        <ToggleRow
          title="Show Puff"
          hint="Puff stands in the corner of every teacher page. Press Puff to have a page explained."
          checked={on}
          onChange={(next) => setPuffPref('on', next)}
        />
        <ToggleRow
          title="Puff speaks aloud"
          hint="When this is off, you read Puff’s words in its bubble."
          checked={aloud}
          disabled={!on}
          onChange={(next) => setPuffPref('aloud', next)}
        />
      </section>
      <section className="tset-section">
        <h2 className="tset-section__title">See the guide again</h2>
        <p className="tset-section__hint">Puff shows you where things are on Home.</p>
        <Link to="/teacher?tour=1" className="tset-btn tset-btn--ghost">Show me around</Link>
      </section>
    </SettingsDetailShell>
  )
}
