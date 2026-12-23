/**
 * ProfileAvatar — the picture a person chose, wherever their own account is
 * drawn: the learner header, My Profile, the site's nav bar.
 *
 * A photo first, then a character, then whatever the caller passes as
 * `fallback` (an initial). Name & avatar saves one or the other, never both,
 * and before this the photo was saved and drawn on no other screen. A photo
 * that does not load falls through to the next in line.
 */
import { useState } from 'react'
import CharacterAvatar from './CharacterAvatar'
import { getAvatar } from './learnerAvatarManifest'
import { safeImageSrc } from '../utils/safeImageSrc'

export function hasProfilePicture(profile) {
  return Boolean(safeImageSrc(profile?.avatarPhotoUrl) || getAvatar(profile?.avatarCharacter))
}

export default function ProfileAvatar({ profile, className = 'w-full h-full', fallback = null }) {
  const photo = safeImageSrc(profile?.avatarPhotoUrl)
  const [brokenPhoto, setBrokenPhoto] = useState(null)
  if (photo && photo !== brokenPhoto) {
    return (
      <img
        className={className}
        src={photo}
        alt="Your photo"
        draggable="false"
        style={{ objectFit: 'cover' }}
        onError={() => setBrokenPhoto(photo)}
      />
    )
  }
  if (getAvatar(profile?.avatarCharacter)) {
    return <CharacterAvatar characterId={profile.avatarCharacter} className={className} />
  }
  return fallback
}
