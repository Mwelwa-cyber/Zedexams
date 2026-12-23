import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import ProfileAvatar from './ProfileAvatar'
import { AVATARS } from './learnerAvatarManifest'

const PHOTO = 'data:image/jpeg;base64,AAAA'

describe('ProfileAvatar', () => {
  it('draws the uploaded photo, and the character if the photo does not load', () => {
    render(<ProfileAvatar profile={{ avatarPhotoUrl: PHOTO, avatarCharacter: AVATARS[0].id }} />)
    expect(screen.getByRole('img')).toHaveAttribute('src', PHOTO)
    fireEvent.error(screen.getByRole('img'))
    expect(screen.getByRole('img', { name: AVATARS[0].name })).toBeInTheDocument()
  })

  it('falls back to the initial with no picture, or one it should not load', () => {
    render(<ProfileAvatar profile={{ avatarPhotoUrl: 'javascript:alert(1)' }} fallback={<b>Z</b>} />)
    expect(screen.queryByRole('img')).toBeNull()
    expect(screen.getByText('Z')).toBeInTheDocument()
  })
})
