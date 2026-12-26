/**
 * Regression guard for page-break-aware PDF pagination.
 *
 * The real "Download PDF" path (src/utils/htmlToPdf.js) rasterises the whole
 * export into one tall html2canvas bitmap, then slices it into A4 pages. The
 * original slicer cut at FIXED page-height intervals, so a question/passage/
 * table that happened to straddle a page boundary was chopped in half — the
 * exact "diagrams/questions don't come out right in the download" bug teachers
 * hit on multi-page exams (e.g. a fill-in table split across pages 1→2).
 *
 * `chooseSliceBottom` is the pure decision the slicer makes per page. These
 * tests pin the behaviour: keep blocks whole, honour explicit page breaks,
 * and always make forward progress so the loop can't stall.
 *
 * Plain `node` assertion script (see CLAUDE.md "Two test suites").
 */

import { chooseSliceBottom, planPdfPages, planPdfRuns, readPageRule } from '../src/utils/htmlToPdf.js'

let failures = 0
function check(cond, msg) {
  if (cond) {
    console.log(`✓ ${msg}`)
  } else {
    console.error(`✗ ${msg}`)
    failures += 1
  }
}

const PAGE = 1000 // canvas px that fit on one A4 page, for these scenarios

// 1. Content that fits within the remaining canvas → run to the bottom.
check(
  chooseSliceBottom({ sliceTop: 0, limit: 1000, canvasHeight: 800, atomic: [], forced: [] }) === 800,
  'final/short page runs to the bottom of the canvas',
)

// 2. No block straddles the boundary → cut exactly at the page limit.
check(
  chooseSliceBottom({
    sliceTop: 0,
    limit: PAGE,
    canvasHeight: 1500,
    atomic: [{ top: 100, bottom: 400 }, { top: 1100, bottom: 1400 }],
    forced: [],
  }) === PAGE,
  'cuts at the page limit when no block straddles it',
)

// 3. A question straddles the boundary → pull the cut up to its top so the
//    whole question moves to the next page intact. THIS is the reported bug.
check(
  chooseSliceBottom({
    sliceTop: 0,
    limit: PAGE,
    canvasHeight: 1500,
    atomic: [{ top: 900, bottom: 1100 }],
    forced: [],
  }) === 900,
  'straddling block is pushed wholesale onto the next page (no mid-question cut)',
)

// 3b. …and the next page then contains that block intact.
check(
  chooseSliceBottom({
    sliceTop: 900,
    limit: 1900,
    canvasHeight: 1500,
    atomic: [{ top: 900, bottom: 1100 }],
    forced: [],
  }) === 1500,
  'the pushed block lands intact on the following page',
)

// 4. Among several straddling candidates, take the highest top (earliest cut).
check(
  chooseSliceBottom({
    sliceTop: 0,
    limit: PAGE,
    canvasHeight: 2000,
    atomic: [{ top: 980, bottom: 1200 }, { top: 940, bottom: 1050 }],
    forced: [],
  }) === 940,
  'with multiple straddling blocks, cuts above the earliest one',
)

// 5. An explicit page break inside the page wins over block logic.
check(
  chooseSliceBottom({
    sliceTop: 0,
    limit: PAGE,
    canvasHeight: 1500,
    atomic: [{ top: 900, bottom: 1100 }],
    forced: [600],
  }) === 600,
  'explicit page break takes priority over keep-together blocks',
)

// 6. A page break beyond the page limit is ignored on this page.
check(
  chooseSliceBottom({
    sliceTop: 0,
    limit: PAGE,
    canvasHeight: 1500,
    atomic: [],
    forced: [1300],
  }) === PAGE,
  'a page break past the limit is left for a later page',
)

// 7. A block taller than a whole page (starts at the page top) can't be saved —
//    the hard cut stands so the loop still advances and never stalls.
const oversized = chooseSliceBottom({
  sliceTop: 0,
  limit: PAGE,
  canvasHeight: 3000,
  atomic: [{ top: 0, bottom: 2500 }],
  forced: [],
})
check(oversized === PAGE && oversized > 0, 'an oversized block is hard-cut (forward progress guaranteed)')

// 8. Earlier forced break is chosen when several fall inside the page.
check(
  chooseSliceBottom({
    sliceTop: 0,
    limit: PAGE,
    canvasHeight: 2000,
    atomic: [],
    forced: [800, 500, 950],
  }) === 500,
  'the earliest in-page break is taken first',
)

// 9. A line of text is never cut through.
check(
  chooseSliceBottom({ sliceTop: 0, limit: PAGE, canvasHeight: 2000, lines: [{ top: 990, bottom: 1010 }, { top: 975, bottom: 995 }] }) === 975,
  'the cut moves above a line of text, and above the line beside it',
)

// 10. Whole-document plans: margins, repeated table heading, no blank page.
{
  const base = { pageHeightPx: PAGE, margin: 50 }
  const short = planPdfPages({ ...base, canvasHeight: 1400, contentBottom: 700 })
  check(short.length === 1 && short[0].bottom === 700, 'a document shorter than its frame is one page, not two')

  const pad = planPdfPages({ ...base, canvasHeight: 1030, contentBottom: 960 })
  check(pad.length === 1, 'space after the last word does not start a new page')

  const rows = Array.from({ length: 30 }, (_, i) => ({ top: 100 + i * 60, bottom: 160 + i * 60 }))
  const table = planPdfPages({
    ...base, canvasHeight: 1950, contentBottom: 1900, atomic: rows, lines: rows,
    tables: [{ headTop: 60, headBottom: 100, bottom: 1900 }],
  })
  check(table.length === 3 || table.length === 2, 'a long table runs on')
  check(table[0].head === null && table.slice(1).every((p) => p.head && p.head.top === 60), 'its heading row is drawn again on every later page')
  check(table[0].offset === 0 && table.slice(1).every((p) => p.offset === 50), 'later pages start a margin below the paper edge')
  check(table.every((p) => p.top === 0 || rows.some((r) => r.top === p.top)), 'every page starts at the top of a row')
  // Two tables side by side, and the left one is finished: only the one that runs on.
  const beside = planPdfPages({
    canvasHeight: 2000, pageHeightPx: PAGE, margin: 40, contentBottom: 1900,
    tables: [
      { headTop: 60, headBottom: 100, bottom: 500, left: 0, right: 300 },
      { headTop: 60, headBottom: 100, bottom: 1900, left: 340, right: 700 },
    ],
  })
  check(beside.length > 1 && beside.slice(1).every((p) => p.head && JSON.stringify(p.head.across) === '[{"left":340,"right":700}]'), 'a finished table beside it does not get its heading again')
  check(table.every((p) => p.offset + (p.head ? 40 : 0) + (p.bottom - p.top) <= PAGE), 'nothing is placed past the foot of the page')
  check(table[table.length - 1].bottom === 1900 && table.every((p, i) => i === 0 || p.top === table[i - 1].bottom), 'no row is dropped or repeated')

  // The register: each month is a section with its own padding.
  const months = planPdfPages({
    ...base, canvasHeight: 1900, contentBottom: 1890, forced: [950],
    lines: [{ top: 30, bottom: 60 }, { top: 930, bottom: 945 }, { top: 980, bottom: 1010 }, { top: 1870, bottom: 1890 }],
  })
  check(months.length === 2 && months[1].top === 950 && months[1].offset === 0, 'a section with its own space keeps its layout')
  const tight = planPdfPages({ ...base, canvasHeight: 1200, contentBottom: 1190, forced: [600], lines: [{ top: 10, bottom: 30 }, { top: 605, bottom: 640 }] })
  check(tight[1].offset === 45, 'a section with no space of its own is moved down to the margin')
}

// ── A document that leaves its margins to @page (the assessment paper) ──────
{
  const paper = readPageRule(`<style>
    @page { size: A5 landscape; margin: 14mm 12mm 18mm;
      @top-right { content: "Page " counter(page) " of " counter(pages); } }
    @page :first { @top-right { content: none; } }
    @page wide { margin: 1mm; }
  </style>`)
  check(paper.format === 'a5' && paper.orientation === 'landscape', 'the paper size and direction come from @page')
  check(JSON.stringify(paper.margins) === '{"top":14,"right":12,"bottom":18,"left":12}', 'the margins come from @page')
  check(paper.numbered && !paper.firstNumbered, 'pages are numbered, but not a cover page')
  const plain = readPageRule('<style>@page{margin:12mm}</style>')
  check(plain.format === 'a4' && plain.margins.left === 12 && !plain.numbered, 'a plain rule reads as A4 with one margin all round')
}

// ── A long document is drawn in parts a cheap phone can hold ────────────────
{
  const pages = Array.from({ length: 14 }, (_, i) => ({ top: i * 2200, bottom: (i + 1) * 2200 }))
  const runs = planPdfRuns(pages)
  check(runs.length === 3 && runs.every((r) => r.bottom - r.top <= 13500), 'fourteen pages are drawn in three parts')
  check(runs.flatMap((r) => r.pages).length === 14 && runs.every((r, i) => !i || r.top === runs[i - 1].bottom), 'no page is lost or drawn twice')
  check(planPdfRuns(pages.slice(0, 6)).length === 1, 'six pages are one picture, as before')
}

if (failures) {
  console.error(`\n✗ html-to-pdf pagination guard FAILED (${failures} issue(s)).`)
  process.exit(1)
}
console.log('\n✓ html-to-pdf pagination guard passed.')
