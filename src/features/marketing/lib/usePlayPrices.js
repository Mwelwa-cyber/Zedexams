import { useEffect, useState } from 'react'
import { isNativePlatform } from '../../../utils/runtime'
import { playChargeEvery } from '../../../utils/playBillingCatalog'

/**
 * Google Play's own prices for these plans, in the Android app only:
 * `{ monthly: { price: 'ZMW 60.00', every: 'every month' } }`. Empty on the website, while they load
 * and when Google Play cannot be asked, so the caller says "See the price in
 * Google Play" and never a price of ours.
 */
export default function usePlayPrices(planIds) {
  const [prices, setPrices] = useState({})
  const wanted = planIds.join(',')
  useEffect(() => {
    if (!isNativePlatform() || !wanted) return undefined
    let gone = false
    import('../../../utils/playBilling')
      .then((m) => m.fetchPlayProducts(wanted.split(',')))
      .then((items) => {
        if (gone) return
        setPrices(Object.fromEntries(items.filter((i) => i.priceString)
          .map((i) => [i.planId, { price: i.priceString, every: playChargeEvery(i.planId) }])))
      })
      .catch(() => {})
    return () => { gone = true }
  }, [wanted])
  return prices
}
