/**
 * The friend beside the bubble, one at a time. The drawings and the moves are
 * the ones the rest of the site uses (shared/characters); here they also speak.
 */
import { createBlop } from '../../../shared/characters/blop/blopPlayer.js'
import { hushBlop } from '../../../shared/characters/blop/blopSounds.js'
import { createPuff } from '../../../shared/characters/puff/puffPlayer.js'
import { createPuffStage } from '../../../shared/characters/puff/puffStage.js'
import { createZing, loadDrawings } from '../../../shared/characters/zing/zingPlayer.js'

const STILL = { blop: '/images/characters/friends/blop-page.webp', zing: '/images/characters/friends/zing-start.webp' }
export const FRIEND_NAMES = { blop: 'Blop', zing: 'Zing', puff: 'Puff' }

/** Fetched before it is needed, so that Zing's lips are there with its first word. */
export const getZingReady = () => loadDrawings().catch(() => {})

/** Someone who has asked their device for less movement gets the friends standing still. */
const wantsStill = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches)

/**
 * @param {HTMLElement} host
 * @param {ReturnType<import('../../../shared/characters/voice/talk.js').createTalk>} talk
 * @param {Function} [tapped]  told when someone taps the friend
 */
export function friendIn(host, talk, tapped) {
  let turn = 0
  let friend = null
  const still = wantsStill()
  const onTap = () => { friend?.tap?.(); hushBlop(); tapped?.() }
  if (tapped) host.addEventListener('click', onTap)
  return {
    /**
     * `act` is one of the friend's acts. "stage:jump" is Puff on the big stage, acting
     * a verb out, and "close:stand" is that same Puff at its usual size.
     */
    async show(who, act) {
      const [size, name] = act.split(':')
      const staged = who === 'puff' && name
      if (staged && friend?.to) { friend.to(staged); return }
      const mine = ++turn
      const before = friend
      friend = null
      const place = document.createElement('span')
      place.className = 'gl-friend-place'
      if (STILL[who]) place.innerHTML = `<img src="${STILL[who]}" alt="">`
      const stage = document.createElement('span')
      stage.className = 'gl-friend-stage'
      place.append(stage)
      before?.destroy()
      host.textContent = ''
      host.append(place)
      host.dataset.who = who
      if (tapped) host.setAttribute('aria-label', `${FRIEND_NAMES[who]}, say it again`)
      const mouth = talk.mouthOf(who)
      if (still && !staged) {
        if (who === 'puff') friend = createPuff(stage, act, { still: true })
        return
      }
      try {
        const made = who === 'blop' ? await createBlop(stage, 'page', mouth)
          : who === 'zing' ? await createZing(stage, act, [], mouth)
            : staged ? createPuffStage(stage, staged, mouth, size === 'close') : createPuff(stage, act, { voice: mouth })
        if (mine !== turn) { made.destroy(); return }
        friend = made
        place.querySelector('img')?.remove()
        made.play()
        if (talk.isTalking()) made.talk()
      } catch { /* the still picture stays */ }
    },
    /** It has begun to speak: its lips move until the line ends. */
    talk() { if (!still || friend?.to) friend?.talk?.() },
    pause() { friend?.pause?.() },
    carryOn() { friend?.play?.() },
    leave() { turn += 1; host.removeEventListener('click', onTap); friend?.destroy(); friend = null },
  }
}
