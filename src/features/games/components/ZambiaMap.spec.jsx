/**
 * Behaviour tests for the map's names, at the width a phone really draws it.
 *
 * The layout rules — the pixel floor, which names give way to which, where
 * "North-Western" breaks — are checked across every width and every set of
 * provinces in scripts/test-know-zambia.mjs, and deliberately not repeated
 * here. What this file tests is the part only the rendered map can get wrong:
 *
 *   THE MEASURED WIDTH REACHES THE NAMES. The bug was that names were sized
 *   in viewBox units only, so on a 360px phone "Copperbelt" was drawn 5.4px
 *   tall. The core can return a readable size and the component can still
 *   print the old one — it measures its own width for the tap halos, and the
 *   names have to use that same measurement.
 *
 *   UNMEASURED, NOTHING MOVES. jsdom has no layout, so every other spec in
 *   the suite renders this map at width 0. That path must stay the layout
 *   those specs were written against.
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render } from '@testing-library/react'

import ZambiaMap from './ZambiaMap'
import { ZAMBIA_FACTS, ZAMBIA_PROVINCES_GEO } from '../../../data/zambiaGeography'
import { buildGeometry, labelSizeFor, PROVINCE_CODES } from '../lib/knowZambiaCore'

const GEO = buildGeometry(ZAMBIA_PROVINCES_GEO.provinces)
const MAIN = '0 0 100 81.5'
const WORLD = '-27 -23 154 130'
/* A 360px phone: the page's 18px padding, the card's 12px margin and its 8px
   padding come off each side, which leaves the drawing 284px. */
const PHONE_MAP_PX = 284

const allPlaced = Object.fromEntries(PROVINCE_CODES.map((code) => [code, 'ok']))
const allAnchors = Object.fromEntries(PROVINCE_CODES.map((code) => [code, 'anchor']))

function drawnAt(width) {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
    width, height: width * 0.815, top: 0, left: 0, right: width, bottom: width * 0.815, x: 0, y: 0, toJSON: () => ({}),
  })
}

const fontSizeOf = (node) => Number(/font-size:\s*([\d.]+)px/.exec(node?.getAttribute('style') || '')?.[1])
const labelFor = (name) => [...document.querySelectorAll('text.lhx-kz-label')]
  .find((node) => node.textContent === name)

afterEach(() => {
  vi.restoreAllMocks()
})

describe('ZambiaMap names', () => {
  it('draws every province name at a readable size on a 360px phone', () => {
    drawnAt(PHONE_MAP_PX)
    render(
      <ZambiaMap geo={GEO} provinces={ZAMBIA_PROVINCES_GEO.provinces} viewBox={MAIN} state={allPlaced} />,
    )
    const scale = PHONE_MAP_PX / 100
    for (const code of PROVINCE_CODES) {
      const node = labelFor(GEO[code].name)
      expect(node, `${GEO[code].name} is not named on the map`).toBeTruthy()
      const onScreen = fontSizeOf(node) * scale
      expect(onScreen, `${GEO[code].name} is ${onScreen.toFixed(1)}px tall`).toBeGreaterThanOrEqual(10)
    }
    // The one this guards: 5.4px before the fix.
    expect(labelSizeFor(GEO.cb) * scale).toBeLessThan(6)
    expect(fontSizeOf(labelFor('Copperbelt')) * scale).toBeGreaterThan(10)
  })

  it('sets North-Western on two lines and outlines a name wider than its province', () => {
    drawnAt(PHONE_MAP_PX)
    render(
      <ZambiaMap geo={GEO} provinces={ZAMBIA_PROVINCES_GEO.provinces} viewBox={MAIN} state={allPlaced} />,
    )
    const lines = [...labelFor('North-Western').querySelectorAll('tspan')].map((node) => node.textContent)
    expect(lines).toEqual(['North-', 'Western'])
    expect(labelFor('Copperbelt').querySelector('tspan')).toBeNull()
    expect(labelFor('Copperbelt').classList.contains('is-over')).toBe(true)
    expect(labelFor('Western').classList.contains('is-over')).toBe(false)
  })

  it('keeps the old layout until the map has a measured width', () => {
    // No mock: jsdom reports width 0, as it does for every other spec.
    render(
      <ZambiaMap geo={GEO} provinces={ZAMBIA_PROVINCES_GEO.provinces} viewBox={MAIN} state={allPlaced} />,
    )
    for (const code of PROVINCE_CODES) {
      const node = labelFor(GEO[code].name)
      expect(fontSizeOf(node)).toBeCloseTo(labelSizeFor(GEO[code]), 2)
      expect(node.querySelector('tspan')).toBeNull()
      expect(node.classList.contains('is-over')).toBe(false)
    }
  })

  it('lifts the neighbours view too, where the camera is pulled back', () => {
    drawnAt(PHONE_MAP_PX)
    const zones = ZAMBIA_FACTS.neighbours.map((n) => ({ code: n.code, name: n.name, zone: n.zone, side: n.side }))
    render(
      <ZambiaMap
        geo={GEO}
        provinces={ZAMBIA_PROVINCES_GEO.provinces}
        viewBox={WORLD}
        state={allAnchors}
        zones={zones}
        zoneState={{ cd: 'ok', mw: 'no' }}
        onTapZone={() => {}}
      />,
    )
    const scale = PHONE_MAP_PX / 154
    const congo = [...document.querySelectorAll('text.lhx-kz-zlab.is-on')].find((node) => node.textContent === 'DR Congo')
    expect(fontSizeOf(congo) * scale).toBeGreaterThan(10)
    const ask = [...document.querySelectorAll('text.lhx-kz-zlab')].find((node) => node.textContent === '?')
    expect(fontSizeOf(ask) * scale).toBeGreaterThanOrEqual(11.9)
    const cross = document.querySelector('text.lhx-kz-mark.is-wrong')
    expect(fontSizeOf(cross) * scale).toBeGreaterThanOrEqual(11.9)
    // Province names were 3.5–5.7px here; none is left under 6.5px.
    for (const code of PROVINCE_CODES) {
      expect(fontSizeOf(labelFor(GEO[code].name)) * scale).toBeGreaterThanOrEqual(6.5)
    }
  })

  it('slides a town name in from the edge instead of cutting it off', () => {
    drawnAt(244) // a 320px phone
    const chipata = ZAMBIA_FACTS.capitals.find((c) => c.town === 'Chipata')
    render(
      <ZambiaMap
        geo={GEO}
        provinces={ZAMBIA_PROVINCES_GEO.provinces}
        viewBox={MAIN}
        projection={ZAMBIA_PROVINCES_GEO.projection}
        state={{ ea: 'ok' }}
        pin={{ lon: chipata.lon, lat: chipata.lat, label: 'Chipata' }}
      />,
    )
    const dot = document.querySelector('.lhx-kz-pin circle')
    const name = document.querySelector('.lhx-kz-pin text')
    expect(name.textContent).toBe('Chipata')
    expect(fontSizeOf(name) * 2.44).toBeCloseTo(11, 0)
    expect(Number(name.getAttribute('x'))).toBeLessThan(Number(dot.getAttribute('cx')))
  })
})
