/**
 * SoundToggle — the speaker button on the quiz screens.
 *
 * One tap turns the quiz sounds off or on. The choice is kept on this device
 * (localStorage, the same `zedexams_sfx_muted` switch the results pages use),
 * so a learner who mutes in class stays muted on the next quiz.
 *
 * Turning sound back ON plays the right-answer chime, so the learner hears at
 * once that it works (and the tap itself starts the audio on iPhone).
 *
 * Styling is the caller's: each quiz screen passes its own icon-button class
 * so the toggle sits in its toolbar like the buttons beside it.
 */
import useSoundEffects from '../../hooks/useSoundEffects'
import Icon from './Icon'
import { Volume2, VolumeX } from './icons'

export default function SoundToggle({ className = '', size = 'sm', style }) {
  const { isMuted, toggleMute, primeSounds, playRight } = useSoundEffects()
  // A pressed toggle keeps ONE name ("Mute quiz sounds") and says its state
  // through aria-pressed; the tooltip says what a tap will do.
  const tip = isMuted ? 'Sounds are off. Tap to turn them on' : 'Sounds are on. Tap to turn them off'
  return (
    <button
      type="button"
      className={className}
      style={style}
      aria-label="Mute quiz sounds"
      aria-pressed={isMuted}
      title={tip}
      data-testid="quiz-sound-toggle"
      onClick={() => {
        primeSounds()
        const nowMuted = toggleMute()
        if (!nowMuted) playRight()
      }}
    >
      <Icon as={isMuted ? VolumeX : Volume2} size={size} />
    </button>
  )
}
