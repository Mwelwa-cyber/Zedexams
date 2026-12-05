import useLoginSessions from '../lib/useLoginSessions'
import Icon from '../../../shared/components/Icon'
import { Clock, ComputerDesktop, LogOut, Smartphone } from '../../../shared/components/icons'
import {
  HISTORY_STATUS_LABEL,
  deviceLabel,
  formatDateTime,
  methodLabel,
  relativeTime,
} from '../../../shared/utils/loginSessionCore'

const KIND_ICON = { desktop: ComputerDesktop, phone: Smartphone, tablet: Smartphone }

function Skeleton() {
  return (
    <p className="tset-help" role="status" style={{ margin: 0 }}>Loading your sign-in record…</p>
  )
}

function ErrorLine({ message, onRetry }) {
  return (
    <div>
      <p className="tset-help" role="alert" style={{ color: '#b91c1c', fontWeight: 700, margin: '0 0 8px' }}>
        {message}
      </p>
      <button type="button" className="tset-btn tset-btn--ghost tset-btn--sm" onClick={onRetry}>
        Try again
      </button>
    </div>
  )
}

// Active devices + Login history, both derived from one read of
// users/{uid}/loginSessions (see src/services/loginSessions). Rendered as two
// sections so each keeps its own heading, but they share one fetch.
export default function LoginActivitySections() {
  const {
    loading, error, active, history, busyId, notice, reload, signOutDevice, signOutOthers,
  } = useLoginSessions()
  const others = active.filter((s) => !s.current)

  return (
    <>
      <section className="tset-section" aria-labelledby="sec-devices-title">
        <h2 className="tset-section__title" id="sec-devices-title">Active devices</h2>
        <p className="tset-section__hint">
          Browsers and apps where you are signed in. Signing a device out takes effect the next
          time it is online with ZedExams open. Sign-ins from before this list existed won't appear.
        </p>
        {loading ? <Skeleton /> : error ? (
          <ErrorLine message={error} onRetry={reload} />
        ) : active.length === 0 ? (
          <p className="tset-help" style={{ margin: 0 }}>
            No devices recorded yet. This one will appear after your next sign-in.
          </p>
        ) : (
          <>
            <div className="tset-card">
              {active.map((s) => (
                <div key={s.id} className="tset-row tset-row--static">
                  <span className="tset-row__badge tset-row__badge--blue">
                    <Icon as={KIND_ICON[s.deviceKind] || ComputerDesktop} size="sm" aria-hidden="true" />
                  </span>
                  <span className="tset-row__text">
                    <p className="tset-row__title">{deviceLabel(s)}</p>
                    <p className="tset-row__desc">
                      {s.current ? 'Active now' : `Last active ${relativeTime(s.lastSeenAt)}`}
                      {' · '}Signed in {formatDateTime(s.signedInAt)}
                    </p>
                  </span>
                  {s.current ? (
                    <span className="tset-row__soon">This device</span>
                  ) : (
                    <button
                      type="button"
                      className="tset-btn tset-btn--ghost tset-btn--sm"
                      disabled={busyId != null}
                      onClick={() => signOutDevice(s.id)}
                      aria-label={`Sign out ${deviceLabel(s)}`}
                    >
                      <Icon as={LogOut} size="sm" aria-hidden="true" />
                      {busyId === s.id ? 'Signing out…' : 'Sign out'}
                    </button>
                  )}
                </div>
              ))}
            </div>
            {others.length > 0 && (
              <div className="tset-upload__actions" style={{ marginTop: 10 }}>
                <button
                  type="button"
                  className="tset-btn tset-btn--ghost tset-btn--sm"
                  disabled={busyId != null}
                  onClick={signOutOthers}
                >
                  {busyId === 'all' ? 'Signing out…' : `Sign out all other devices (${others.length})`}
                </button>
              </div>
            )}
            {notice && (
              <p className="tset-help" role="status" style={{ marginTop: 10, fontWeight: 700 }}>{notice}</p>
            )}
            <p className="tset-help" style={{ marginTop: 10 }}>
              Don't recognise one? Sign it out, then change your password above.
            </p>
          </>
        )}
      </section>

      <section className="tset-section" aria-labelledby="sec-history-title">
        <h2 className="tset-section__title" id="sec-history-title">Login history</h2>
        <p className="tset-section__hint">Your most recent sign-ins, newest first.</p>
        {loading ? <Skeleton /> : error ? (
          <ErrorLine message={error} onRetry={reload} />
        ) : history.length === 0 ? (
          <p className="tset-help" style={{ margin: 0 }}>No sign-ins recorded yet.</p>
        ) : (
          <div className="tset-card">
            {history.map((s) => (
              <div key={s.id} className="tset-row tset-row--static">
                <span className="tset-row__badge tset-row__badge--slate">
                  <Icon as={Clock} size="sm" aria-hidden="true" />
                </span>
                <span className="tset-row__text">
                  <p className="tset-row__title">{deviceLabel(s)}</p>
                  <p className="tset-row__desc">
                    {formatDateTime(s.signedInAt)} · {methodLabel(s.method)}
                  </p>
                </span>
                <span className="tset-row__soon">
                  {s.current ? 'This device' : HISTORY_STATUS_LABEL[s.status]}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  )
}
