/**
 * LearnerPageTop: the top of every learner page. One title size.
 *
 * Back sits on its own line above the title, with the name of the page it goes
 * to. The five tab pages pass no `back`.
 *
 *   const back = useBackTo('/games')   // shared/hooks/useGoBack.js
 *   <LearnerPageTop
 *     back={back}
 *     title="Spelling Bee" sub="Same 10 words. Who spells more?"
 *     action={<Link className="lhx-iconbtn" to="/settings" aria-label="Settings">…</Link>}
 *   />
 *
 * `back` is what useBackTo returns, `{ label, go }`, or `{ label, to }`.
 */
import LearnerBackButton from './LearnerBackButton'
import '../styles/learnerTheme.css'

export default function LearnerPageTop({ back, title, sub, action, className = '' }) {
  return (
    <header className={`lhx-page-top ${className}`.trim()}>
      {back && <LearnerBackButton label={back.label} onClick={back.go} to={back.to} />}
      <div className="lhx-page-top-row">
        <div className="lhx-page-top-main">
          <h1 className="lhx-page-title">{title}</h1>
          {sub && <p className="lhx-page-sub">{sub}</p>}
        </div>
        {action}
      </div>
    </header>
  )
}
