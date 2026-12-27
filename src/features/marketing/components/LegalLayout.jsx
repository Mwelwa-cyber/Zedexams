import Button from '../../../shared/components/Button'
import Icon from '../../../shared/components/Icon'
import PublicFooter from '../../../shared/components/PublicFooter'
import PublicHeader from '../../../shared/components/PublicHeader'
import { useGoBack } from '../../../shared/hooks/useGoBack'
import { ArrowLeft } from '../../../shared/components/icons'

/**
 * Lightweight chrome shared by the legal pages, /child-safety, /preferences and /status.
 *
 * The same bar and foot as every public page, one way back, and a centred
 * column of words. Keep it plain: these pages are documents.
 */
export default function LegalLayout({ title, lastUpdated, children }) {
  // Opened from everywhere: a footer, Settings, half way through signing up.
  // So it is a plain step back, and the front page when nothing is behind.
  const goBack = useGoBack('/')
  return (
    <div className="min-h-screen theme-bg theme-text font-body">
      <PublicHeader />

      <main className="mx-auto w-full max-w-3xl px-5 sm:px-8 pt-4 pb-12 sm:pb-16">
        <Button
          type="button" variant="ghost" size="sm" onClick={goBack}
          className="!min-h-[44px] -ml-3 mb-4" leadingIcon={<Icon as={ArrowLeft} size="sm" />}
        >
          Back
        </Button>
        <h1 className={`font-display font-black text-3xl max-[359px]:text-2xl sm:text-4xl break-words ${lastUpdated ? 'mb-2' : 'mb-6'}`}>{title}</h1>
        {lastUpdated && (
          <p className="theme-text-muted text-sm mb-10">Last updated: {lastUpdated}</p>
        )}
        <div className="legal-prose space-y-6 theme-text">
          {children}
        </div>
      </main>

      <PublicFooter person />
    </div>
  )
}
