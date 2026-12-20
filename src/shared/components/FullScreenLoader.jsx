// Branded full-screen loader for the auth-resolution window (cold start +
// sign-in). It mirrors the inline boot skeleton in index.html (the real
// ZedExams logo over one thin orange line) so the hand-off from the pre-React
// skeleton to React is seamless — no flash of a blank white page while
// Firebase restores the session, the Firestore profile round-trips, and the
// first route chunk downloads.
//
// THE LOOK (operator's pick, 2026-12-20): the logo and one thin line, nothing
// else moving. It replaced a glowing ring with a blue arc and an orange arc
// spinning opposite ways around the app icon, a wordmark and a blue-to-orange
// bar, which the operator found "kind of too much". The words (`label`) only
// fade in after a few seconds, so a fast load shows no text at all.
//
// EVERY COLOUR HERE FOLLOWS THE SURFACE IT SITS ON. The canvas is
// `var(--zt-surface)`, so the words and the line's track are tokens from the
// same family, and the logo swaps to its white-ink variant under the Night
// workspace theme (the same `html[data-theme='night']` that makes --zt-* dark).
// A hard-coded ink beside a themed canvas is only correct for whichever theme
// it was picked in: the old wordmark was literal `#1A1F2E` on a Midnight
// canvas of `#1A222E` (1.03:1). test:loader-theme-tokens scans this file for
// exactly that. Each token carries a fallback, so a context without --zt-*
// renders the light look. The logo is a CSS background, not an <img>, so the
// browser downloads only the variant the theme needs.
//
// It REUSES the boot skeleton's `zed-boot-*` class + keyframes names so the
// line keeps moving across the skeleton → React swap; re-defining identical
// rules here is safe and covers the case where the skeleton was already torn
// down. `.zed-boot-loader` is also the marker test:route-contrast waits on.
//
// This is the heavier sibling of <PageLoader /> (a 2px top line). Use this ONLY
// for the initial auth gate, where the app would otherwise show white for
// several seconds on slow Zambian mobile networks. Keep <PageLoader /> for
// in-app route/chunk transitions, which must stay lightweight.
export default function FullScreenLoader({ label }) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      style={{
        position: 'fixed',
        inset: 0,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 28,
        padding: 20,
        boxSizing: 'border-box',
        background: 'var(--zt-surface)',
        fontFamily: "system-ui,-apple-system,'Segoe UI',Roboto,sans-serif",
        zIndex: 9999,
      }}
    >
      <div className="zed-boot-loader" aria-hidden="true">
        <div className="zed-boot-logo" />
      </div>
      <div className="zed-boot-bar" aria-hidden="true">
        <div className="zed-boot-bar-fill" />
      </div>
      {label ? (
        <div
          className="zed-boot-words"
          style={{ fontSize: '0.9rem', color: 'var(--zt-text, #1A1F2E)', fontWeight: 600 }}
        >
          {label}
        </div>
      ) : null}
      <span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>
        Loading ZedExams…
      </span>
      <style>{`
        .zed-boot-loader { width: min(40vw, 150px); aspect-ratio: 312 / 384; display: grid; place-items: center; }
        .zed-boot-logo { width: 100%; height: 100%; background: url(/zedexams-logo.webp?v=2) center / contain no-repeat; }
        html[data-theme='night'] .zed-boot-logo { background-image: url(/zedexams-logo-light.webp?v=1); }
        .zed-boot-bar { position: relative; width: min(56vw, 220px); height: 3px; border-radius: 999px; background: var(--zt-line, #EBD9C2); overflow: hidden; }
        .zed-boot-bar-fill { position: absolute; top: 0; left: 0; height: 100%; width: 40%; border-radius: 999px; background: #C5613F; animation: zed-boot-bar 1.6s cubic-bezier(0.4, 0, 0.2, 1) infinite; }
        .zed-boot-words { animation: zed-boot-words 0.3s ease-out 4s both; }
        @keyframes zed-boot-bar { 0% { left: -40%; width: 40%; } 50% { left: 25%; width: 55%; } 100% { left: 100%; width: 40%; } }
        @keyframes zed-boot-words { from { opacity: 0; } to { opacity: 1; } }
        @media (prefers-reduced-motion: reduce) {
          .zed-boot-bar-fill { animation: none; left: 0; width: 100%; opacity: 0.8; }
        }
      `}</style>
    </div>
  )
}
