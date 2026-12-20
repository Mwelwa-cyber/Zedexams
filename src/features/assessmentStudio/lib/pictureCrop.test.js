/**
 * Unit tests for pictureCrop — the crop step before a picture goes into a paper.
 * Run: node src/features/assessmentStudio/lib/pictureCrop.test.js   (npm run test:picture-crop)
 */

import assert from 'node:assert/strict'
import {
  CROP_SHAPES,
  MIN_CROP,
  MAX_OUTPUT_EDGE,
  WHOLE_PICTURE,
  handlesFor,
  normaliseRect,
  startRect,
  moveRect,
  drawRect,
  resizeRect,
  scaleRect,
  isWholePicture,
  rectToPixels,
  outputSize,
  croppedFileName,
  rectToPercentStyle,
} from './pictureCrop.js'

let passed = 0
const eq = (a, b, msg) => { assert.deepEqual(a, b, msg); passed += 1 }
const ok = (cond, msg) => { assert.ok(cond, msg); passed += 1 }
const near = (a, b, msg, tol = 1e-6) => { assert.ok(Math.abs(a - b) < tol, `${msg}: ${a} vs ${b}`); passed += 1 }

const inside = (r) => r.x >= -1e-9 && r.y >= -1e-9 && r.x + r.w <= 1 + 1e-9 && r.y + r.h <= 1 + 1e-9
// Square in the picture's pixels: width fraction × aspect equals height fraction.
const isSquare = (r, aspect) => Math.abs(r.w * aspect - r.h) < 1e-6

eq(CROP_SHAPES, ['free', 'square'], 'two shapes: Free and Square')
eq(handlesFor('square').sort(), ['ne', 'nw', 'se', 'sw'], 'a square resizes from its corners only')
eq(handlesFor('free').length, 8, 'a free box has corners and edges')

// The picture opens with the whole picture selected.
{
  const r = startRect('free', 4 / 3)
  eq(r, { x: 0, y: 0, w: 1, h: 1 }, 'free starts as the whole picture')
  ok(isWholePicture(r), 'and reads as the whole picture')
}

// Switching to Square on a landscape photo: the biggest square, centred.
{
  const aspect = 4 / 3
  const r = startRect('square', aspect)
  ok(isSquare(r, aspect), 'square in pixels')
  near(r.h, 1, 'full height on a landscape photo')
  near(r.w, 0.75, 'three quarters of the width')
  near(r.x, 0.125, 'centred across')
  ok(!isWholePicture(r), 'a square on a landscape photo is a real crop')
}

// …and on a portrait phone photo.
{
  const aspect = 3 / 4
  const r = startRect('square', aspect)
  ok(isSquare(r, aspect), 'square on portrait')
  near(r.w, 1, 'full width on a portrait photo')
  near(r.y, 0.125, 'centred down')
}

// A square keeps the centre of the box it was made from.
{
  const aspect = 2
  const r = normaliseRect({ x: 0.5, y: 0.2, w: 0.4, h: 0.6 }, 'square', aspect)
  ok(isSquare(r, aspect), 'square')
  near(r.x + r.w / 2, 0.7, 'same centre across')
  near(r.y + r.h / 2, 0.5, 'same centre down')
  ok(inside(r), 'inside the picture')
}

// Moving never resizes and never leaves the picture.
{
  const r = moveRect({ x: 0.6, y: 0.6, w: 0.3, h: 0.3 }, 0.5, 0.5)
  eq([r.w, r.h], [0.3, 0.3], 'size unchanged')
  near(r.x, 0.7, 'pushed back to the right edge')
  near(r.y, 0.7, 'pushed back to the bottom edge')
  const l = moveRect({ x: 0.1, y: 0.1, w: 0.3, h: 0.3 }, -1, 0)
  eq(l.x, 0, 'stops at the left edge')
}

// Drawing a free box works in any direction.
{
  const a = drawRect({ x: 0.8, y: 0.7 }, { x: 0.2, y: 0.1 }, 'free', 1)
  near(a.x, 0.2, 'left'); near(a.y, 0.1, 'top'); near(a.w, 0.6, 'width'); near(a.h, 0.6, 'height')
  const tiny = drawRect({ x: 0.5, y: 0.5 }, { x: 0.5, y: 0.5 }, 'free', 1)
  ok(tiny.w >= MIN_CROP && tiny.h >= MIN_CROP, 'a tap never makes a box smaller than the minimum')
}

// Drawing a square grows from where the finger went down.
{
  const aspect = 16 / 9
  const r = drawRect({ x: 0.2, y: 0.2 }, { x: 0.5, y: 0.9 }, 'square', aspect)
  ok(isSquare(r, aspect), 'square')
  near(r.x, 0.2, 'anchored left'); near(r.y, 0.2, 'anchored top')
  ok(inside(r), 'inside')
  const up = drawRect({ x: 0.9, y: 0.9 }, { x: 0.1, y: 0.1 }, 'square', aspect)
  ok(isSquare(up, aspect), 'square drawn up and left')
  near(up.x + up.w, 0.9, 'anchored right'); near(up.y + up.h, 0.9, 'anchored bottom')
  ok(inside(up), 'inside when drawn up and left')
  const edge = drawRect({ x: 0.9, y: 0.1 }, { x: 1, y: 1 }, 'square', aspect)
  ok(inside(edge) && isSquare(edge, aspect), 'a square drawn near an edge stops at the edge')
}

// Free resize: the opposite side stays put.
{
  const r = resizeRect({ x: 0.2, y: 0.2, w: 0.4, h: 0.4 }, 'se', { x: 0.9, y: 0.7 }, 'free', 1)
  near(r.x, 0.2, 'left kept'); near(r.y, 0.2, 'top kept'); near(r.w, 0.7, 'wider'); near(r.h, 0.5, 'taller')
  const e = resizeRect({ x: 0.2, y: 0.2, w: 0.4, h: 0.4 }, 'e', { x: 0.3, y: 0.95 }, 'free', 1)
  near(e.h, 0.4, 'an edge handle moves one side only'); near(e.w, 0.1, 'narrower')
  const crossed = resizeRect({ x: 0.2, y: 0.2, w: 0.4, h: 0.4 }, 'w', { x: 0.95, y: 0.5 }, 'free', 1)
  near(crossed.w, MIN_CROP, 'dragging past the other side stops at the minimum width')
}

// Square resize from a corner stays square, anchored at the opposite corner.
{
  const aspect = 4 / 3
  const start = normaliseRect({ x: 0.2, y: 0.2, w: 0.3, h: 0.4 }, 'square', aspect)
  const r = resizeRect(start, 'nw', { x: 0.05, y: 0.3 }, 'square', aspect)
  ok(isSquare(r, aspect), 'still square')
  near(r.x + r.w, start.x + start.w, 'right edge anchored')
  near(r.y + r.h, start.y + start.h, 'bottom edge anchored')
  ok(r.w > start.w, 'grew toward the pointer')
  const same = resizeRect(start, 'n', { x: 0.1, y: 0.1 }, 'square', aspect)
  eq(same, start, 'an edge handle does nothing to a square')
  const big = resizeRect(start, 'se', { x: 1, y: 1 }, 'square', aspect)
  ok(inside(big) && isSquare(big, aspect), 'a square dragged past the edge stops at the edge')
}

// Keyboard grow/shrink keeps the centre and the shape.
{
  const aspect = 1.5
  const s = normaliseRect({ x: 0.3, y: 0.3, w: 0.3, h: 0.3 }, 'square', aspect)
  const g = scaleRect(s, 0.1, 'square', aspect)
  ok(isSquare(g, aspect) && g.h > s.h, 'square grows')
  near(g.x + g.w / 2, s.x + s.w / 2, 'centre kept')
  const f = scaleRect({ x: 0.4, y: 0.4, w: 0.2, h: 0.2 }, -0.5, 'free', 1)
  ok(f.w >= MIN_CROP && f.h >= MIN_CROP, 'shrinking stops at the minimum')
  const all = scaleRect(WHOLE_PICTURE, 0.2, 'free', 1)
  eq(all, { x: 0, y: 0, w: 1, h: 1 }, 'growing the whole picture stays the whole picture')
}

// Junk input is tolerated.
{
  const r = normaliseRect({ x: NaN, y: undefined, w: 'a', h: -3 }, 'free', 1)
  ok(inside(r) && r.w >= MIN_CROP && r.h >= MIN_CROP, 'junk becomes a valid box')
  const s = normaliseRect({ x: 0, y: 0, w: 1, h: 1 }, 'square', 0)
  ok(inside(s), 'a zero aspect is treated as 1')
}

// Pixels for canvas.drawImage.
{
  eq(rectToPixels({ x: 0.25, y: 0.5, w: 0.5, h: 0.5 }, 4000, 3000), { sx: 1000, sy: 1500, sw: 2000, sh: 1500 }, 'pixel box')
  const p = rectToPixels({ x: 0.999, y: 0.999, w: 0.05, h: 0.05 }, 100, 100)
  ok(p.sx + p.sw <= 100 && p.sy + p.sh <= 100 && p.sw >= 1, 'never past the picture')
}

// Saved size: modest, never upscaled.
{
  eq(outputSize(4032, 3024), { width: MAX_OUTPUT_EDGE, height: 1200 }, 'a full phone photo comes down to 1600 wide')
  eq(outputSize(3024, 4032), { width: 1200, height: MAX_OUTPUT_EDGE }, 'portrait too')
  eq(outputSize(800, 300), { width: 800, height: 300 }, 'a small crop is not enlarged')
}

// File names.
eq(croppedFileName('IMG_2041.HEIC'), 'IMG_2041-cropped.jpg', 'extension replaced')
eq(croppedFileName('my map (final).png'), 'my-map-final-cropped.jpg', 'odd characters tidied')
eq(croppedFileName(''), 'picture-cropped.jpg', 'no name')

eq(rectToPercentStyle({ x: 0.125, y: 0, w: 0.75, h: 1 }), { left: '12.5%', top: '0%', width: '75%', height: '100%' }, 'percent style')

console.log(`pictureCrop: ${passed} checks passed`)
