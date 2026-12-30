/**
 * Keeps a whole screen of a lesson in sight: the question, the picture and
 * every answer, with nothing hiding below the edge.
 *
 * The owner, 2026-12, on a laptop and on a phone: "There are some words which
 * are hiding underneath until you scroll down … if you don't know that there
 * are words here hiding, you cannot know where the answers are."
 *
 * So the lesson is exactly as tall as the window has left under whatever stands
 * above it (the admin's preview bar), and its content is fitted into that:
 *   1. a picture takes the height that is left over, not a height of its own;
 *   2. where that is too little, everything around it is made a size smaller
 *      (`data-fit` on .gl: "1", "1 2", "1 2 3", each on top of the one before);
 *   3. on a computer, or a phone on its side, a picture stands beside the
 *      question and its answers (`is-wide`);
 *   4. where even that is too little (a very small phone with the largest
 *      words), the middle scrolls, answers under a picture stay pinned, and a
 *      "More below" button says that there is more.
 *
 * A picture is { box, tall(width), least, beside, size(width, height) }: the
 * height it likes at a width, the least it can be read at, whether it may stand
 * beside the question, and how it draws itself into a size.
 */
import { ICONS } from './icons.js'

const SIZES = ['', '1', '1 2', '1 2 3']
const LAST = SIZES.length - 1
// How much of the height it likes a picture keeps before the rest is made smaller.
const KEEP = [0.9, 0.8, 0.65, 0]
const startAt = (tall) => (tall <= 560 ? 2 : tall <= 660 ? 1 : 0)

export function keepOnScreen(app) {
  let picture = null
  let least = 0 // the size this step has come down to. It never jumps back up inside a step.
  let shortest = Infinity
  let was = ''
  const main = () => app.querySelector('main')

  /** How many pixels do not fit. */
  function over(at) {
    const foot = at.parentElement.querySelector('.gl-foot:not(.is-top)') ?? at
    const below = foot.getBoundingClientRect().bottom - app.getBoundingClientRect().bottom
    return Math.max(0, at.scrollHeight - at.clientHeight) + Math.max(0, Math.ceil(below))
  }

  function fit() {
    const at = main()
    if (!at) return
    const tall = Math.max(200, window.innerHeight - (app.getBoundingClientRect().top + window.scrollY))
    const wide = app.parentElement.clientWidth
    if (was !== `${tall} ${wide}`) {
      was = `${tall} ${wide}`
      app.style.setProperty('--gl-h', `${tall}px`)
      least = startAt(tall)
      shortest = Infinity
    }
    const beside = Boolean(picture?.beside) && (wide >= 900 || (wide >= 600 && tall < 480))
    app.classList.toggle('is-wide', beside)
    const down = at.scrollTop
    app.classList.remove('is-long')
    for (let n = least; ; n += 1) {
      app.dataset.fit = SIZES[n]
      least = n
      if (!picture || beside) {
        if (picture) picture.box.style.height = ''
        if (over(at) > 1 && n < LAST) continue
        picture?.size(picture.box.clientWidth, picture.box.clientHeight)
        break
      }
      const width = picture.box.clientWidth
      const likes = Math.round(picture.tall(width))
      picture.box.style.height = `${likes}px`
      const cut = over(at)
      const height = Math.min(shortest, cut ? likes - cut - 1 : likes)
      if (height < likes * KEEP[n] && n < LAST) continue
      shortest = Math.max(picture.least, height)
      picture.box.style.height = `${shortest}px`
      picture.size(width, shortest)
      break
    }
    app.classList.toggle('is-long', over(at) > 1)
    at.scrollTop = down
    sign()
  }

  /** The "More below" button: there while something is still hidden. */
  function sign() {
    const at = main()
    if (!at) return
    let more = app.querySelector('.gl-more')
    const hidden = at.scrollHeight - at.clientHeight - at.scrollTop
    if (!more) {
      if (hidden < 12) return
      at.insertAdjacentHTML('afterend', `<div class="gl-more"><button type="button">More below${ICONS.go}</button></div>`)
      more = app.querySelector('.gl-more')
      more.firstChild.addEventListener('click', () => at.scrollBy({ top: at.clientHeight * 0.7, behavior: 'smooth' }))
    }
    more.hidden = hidden < 12
    // Answers that are pinned under a picture stay clear of it.
    const pinned = picture && !picture.box.contains(at.lastElementChild) && at.lastElementChild !== picture.box ? at.lastElementChild.offsetHeight + 6 : 0
    more.firstChild.style.bottom = `${pinned + 6}px`
  }

  // Whatever is written, comes or goes on the screen is fitted before it is painted.
  // The friends move all the time, inside a place whose size does not change.
  const watch = new MutationObserver((changes) => {
    if (changes.every(({ target }) => target.closest?.('.gl-friend, .gl-more'))) return
    fit()
    watch.takeRecords()
  })
  watch.observe(app, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] })
  // The admin's bar comes after the page: the body grows, the window does not.
  const grown = typeof ResizeObserver === 'function' ? new ResizeObserver(fit) : null
  grown?.observe(document.body)
  window.addEventListener('resize', fit)
  app.addEventListener('scroll', sign, true)
  document.fonts?.ready.then(() => { if (app.isConnected) fit() })

  return {
    /** A new screen, or a new step of the lesson, with its picture if it has one. */
    fresh(next = null) {
      if (picture && picture.box !== next?.box) picture.box.style.height = ''
      picture = next
      was = ''
      const at = main()
      if (at) at.scrollTop = 0
      fit()
    },
    destroy() {
      watch.disconnect()
      grown?.disconnect()
      window.removeEventListener('resize', fit)
      app.removeEventListener('scroll', sign, true)
      app.classList.remove('is-wide', 'is-long')
    },
  }
}
