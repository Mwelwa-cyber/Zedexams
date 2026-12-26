import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const { setStyle } = vi.hoisted(() => ({ setStyle: vi.fn(async () => {}) }))
vi.mock('@capacitor/core', () => ({
  SystemBars: { setStyle },
  SystemBarsStyle: { Dark: 'DARK', Light: 'LIGHT' },
  SystemBarType: { StatusBar: 'StatusBar', NavigationBar: 'NavigationBar' },
}))
vi.mock('./runtime', () => ({ isNativePlatform: () => true }))
import { __resetAdaptiveStatusBarForTest, initAdaptiveStatusBar } from './statusBarManager'

const phone = (chrome) => vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(`Mozilla/5.0 (Linux; Android 11; wv) Chrome/${chrome}.0.0.0 Mobile`)
const icons = () => Object.fromEntries(setStyle.mock.calls.map(([c]) => [c.bar, c.style]))

beforeEach(() => {
  setStyle.mockClear()
  __resetAdaptiveStatusBarForTest()
  document.body.innerHTML = '<header style="background-color: rgb(255,255,255)"></header><footer style="background-color: rgb(20,20,22)"></footer>'
  document.elementFromPoint = (_x, y) => document.body.children[y < 100 ? 0 : 1]
})
afterEach(() => { vi.restoreAllMocks(); __resetAdaptiveStatusBarForTest() })

it('reads each bar from what is behind it: a dark bottom gets light buttons', () => {
  phone(141)
  initAdaptiveStatusBar()
  expect(icons()).toEqual({ StatusBar: 'LIGHT', NavigationBar: 'DARK' })
})

it('an older WebView shows the navy window behind the bars, so both take light icons', () => {
  phone(120)
  initAdaptiveStatusBar()
  expect(icons()).toEqual({ StatusBar: 'DARK', NavigationBar: 'DARK' })
})
