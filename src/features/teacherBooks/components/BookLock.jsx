import { useNavigate } from 'react-router-dom'
import { paywall } from '../../../engines/payment-engine/paywall'
import { PLANS } from '../../../engines/payment-engine/subscriptionConfig'
import { isNativePlatform } from '../../../utils/runtime'
import { freeUnitsText, isWorkbook, isWorksheets, kindName, shortNameOf } from '../lib/bookCore'
import BookPicture from './BookPicture'

/**
 * What stands where a locked unit would open: the site's own upgrade pop-up,
 * drawn as a page of the book. Its button goes straight to the payment screen.
 * On Android the price is Google Play's to show, so no Kwacha price is written
 * (the same rule as subscription/lib/upgradeScenarios.js).
 */
export default function BookLock({ book, unit, onLeave }) {
  const navigate = useNavigate()
  const price = isNativePlatform() ? 0 : PLANS.pro_monthly.priceZMW
  const workbook = isWorkbook(book)
  return (
    <div className="tbk-lock">
      <div className="tbk-lock-card">
        <BookPicture bookId={book.id} name={workbook ? 'cover' : `unit-${unit.n}`} className="is-locked" />
        <span className="tbk-lock-mark" aria-hidden="true">🔒</span>
        <p className="tbk-lock-tag">✦ Pro and Max</p>
        <h2>{workbook ? `The rest of the ${kindName(book)}` : shortNameOf(unit)} {isWorksheets(book) ? 'come' : 'comes'} with Pro</h2>
        <p>
          {workbook
            ? `You have seen the first ${book.freeTo} ${isWorksheets(book) ? 'worksheets. Upgrade to Pro to see every one' : 'pages. Upgrade to Pro to read every page'}${book.answers?.has ? ', with the answers' : ''}.`
            : `You can read ${freeUnitsText(book.freeUnits)} in full. Upgrade to Pro to open all ${book.units.length} units, with their tests and answers.`}
        </p>
        {price ? <p className="tbk-lock-plan"><b>Teacher Pro</b>: K{price}/month</p> : null}
        <button type="button" className="tbk-pay" onClick={() => paywall.show('book-locked', { feature: book.title })}>
          Upgrade to Pro{price ? ` · K${price}/mo` : ''}
        </button>
        <button type="button" className="tbk-later" onClick={onLeave}>Not now</button>
        <p className="tbk-lock-foot">
          <button type="button" onClick={() => navigate('/pricing')}>Compare plans</button>
          {price ? (
            <>
              <span><i style={{ background: '#FFCC00' }} />MoMo</span>
              <span><i style={{ background: '#E60012' }} />Airtel</span>
              <span><i style={{ background: '#00A651' }} />Zamtel</span>
            </>
          ) : null}
        </p>
        <p className="tbk-lock-foot">{price ? 'One payment. It does not renew by itself.' : 'Cancel anytime in the Play Store'}</p>
      </div>
    </div>
  )
}
