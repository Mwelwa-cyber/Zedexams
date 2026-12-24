import { Link } from 'react-router-dom'
import Logo from '../../../shared/components/Logo'
import LearnerBackButton from '../../../shared/components/LearnerBackButton'
import '../auth.css'

/**
 * The one frame sign in and sign up share (2026-12-20).
 *
 * The two doors used to look like two different apps: sign in had the
 * theme-aware `.auth-page` background, a large logo and big type, while
 * sign up drew its own cream panel, a smaller logo with the tagline typed out
 * underneath (the asset already carries it), and a pinned terracotta accent
 * that ignored Midnight. Both now render inside this shell, so the page
 * colour, the card, the logo and the headline sizes cannot drift apart again.
 *
 * `.auth-page` (src/index.css) owns the colours: it follows the reading theme
 * and pins the terracotta accent ramp only on the light themes.
 *
 * @param {object} props
 * @param {React.ReactNode} [props.title]    The page's one heading.
 * @param {React.ReactNode} [props.subtitle] A line under the heading.
 * @param {{label: string, go: () => void}} [props.back] The one way back.
 * @param {boolean} [props.logoLink] The logo opens the home page. Off once an
 *   account exists and a step is still waiting, so a tap cannot lose it.
 * @param {React.ReactNode} props.children
 */
export default function AuthShell({ title, subtitle, back = null, logoLink = true, children }) {
  return (
    <div className="auth-page min-h-screen flex items-start sm:items-center justify-center px-4 py-6 sm:p-8 overflow-y-auto">
      <div className={AUTH_CARD_CLASS}>
        {back && (
          <div className="auth-top">
            <LearnerBackButton label={back.label} onClick={back.go} />
          </div>
        )}
        {/* The asset itself carries the "Practise smart." tagline, so it is
            never repeated as separate text below. */}
        <div className="flex justify-center">
          {logoLink ? (
            <Link to="/" className="auth-logo-link" aria-label="ZedExams home">
              <Logo variant="full" size="lg" />
            </Link>
          ) : <Logo variant="full" size="lg" />}
        </div>
        {title && (
          <div className="text-center mt-3 mb-6">
            <h1 className="text-[30px] sm:text-[32px] font-bold text-[color:var(--text)] tracking-tight">{title}</h1>
            {subtitle && (
              <p className="text-[17px] sm:text-[18px] text-[color:var(--text-muted)] mt-1">{subtitle}</p>
            )}
          </div>
        )}
        {children}
      </div>
    </div>
  )
}

export const AUTH_CARD_CLASS =
  'bg-white rounded-[24px] sm:rounded-[28px] shadow-[0_8px_30px_rgba(17,24,39,0.07)] ' +
  'w-full max-w-[480px] px-6 sm:px-8 pt-8 pb-7 animate-scale-in motion-reduce:animate-none'

/** A link inside a line of small text: the words stay small, the tap is 44px. */
export const AUTH_TEXT_LINK =
  'inline-flex min-h-[44px] items-center px-1 bg-transparent shadow-none font-bold underline'

/** Text fields on both doors: the same height, border, fill and focus ring. */
export const AUTH_INPUT_CLASS =
  'w-full h-14 rounded-[14px] border border-[color:var(--input-border)] bg-[color:var(--input-bg)] ' +
  'text-[color:var(--text)] text-[16px] font-body px-4 outline-none transition-colors ' +
  'placeholder:text-[color:var(--text-muted)] focus:border-[var(--accent)] ' +
  'focus:ring-[3px] focus:ring-[var(--accent)]/20'

export const AUTH_LABEL_CLASS = 'block text-[15px] font-medium text-[color:var(--text)] mb-1.5'
