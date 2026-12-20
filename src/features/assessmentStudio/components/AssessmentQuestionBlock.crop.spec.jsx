/**
 * A picture picked from the phone gallery or computer goes through the crop
 * step before it reaches the upload path — for the question's own picture and
 * for an answer option's. Cancel uploads nothing.
 *
 * Run: npm run test:unit -- AssessmentQuestionBlock.crop
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { QuestionBlock } from './AssessmentQuestionBlock.jsx'

vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 'test-uid' }, userProfile: {} }),
}))
vi.mock('../services/suggestAnswer', () => ({ suggestAnswer: vi.fn() }))
vi.mock('../services/reviseQuestion', () => ({ reviseQuestion: vi.fn() }))
vi.mock('./PictureBankPicker', () => ({ default: () => null }))

URL.createObjectURL = vi.fn(() => 'blob:test/picked')
URL.revokeObjectURL = vi.fn()

function renderCard() {
  const onUploadImage = vi.fn()
  const onUploadOptionImage = vi.fn()
  const onUpdateQuestion = vi.fn()
  const section = {
    id: 's1',
    kind: 'standalone',
    question: {
      localId: 'q-1',
      type: 'mcq',
      text: 'Which animal is shown?',
      options: ['Lion', 'Goat', 'Cow', 'Dog'],
      correctAnswer: 0,
      marks: 1,
    },
  }
  const view = render(
    <QuestionBlock
      section={section}
      sectionIndex={0}
      parts={[]}
      questionNumbers={{ 'q-1': 1 }}
      paperMeta={{}}
      onEditQuestion={vi.fn()}
      onMoveSection={vi.fn()}
      onRemoveSection={vi.fn()}
      onDuplicateSection={vi.fn()}
      onUpdateQuestion={onUpdateQuestion}
      onUploadImage={onUploadImage}
      onRemoveImage={vi.fn()}
      onUploadOptionImage={onUploadOptionImage}
      onRemoveOptionImage={vi.fn()}
      onAssignSectionToPart={vi.fn()}
      onToggleLock={vi.fn()}
      onRewriteQuestion={vi.fn()}
    />,
  )
  return { ...view, onUploadImage, onUploadOptionImage, onUpdateQuestion }
}

const photo = () => new File(['jpg'], 'goat.jpg', { type: 'image/jpeg' })

// In DOM order: the question's picture first, then one per answer option.
const fileInputs = (container) => container.querySelectorAll('input[type="file"]')

function loadPicture() {
  const img = screen.getByAltText('The picture you chose')
  Object.defineProperty(img, 'naturalWidth', { value: 1200, configurable: true })
  Object.defineProperty(img, 'naturalHeight', { value: 900, configurable: true })
  fireEvent.load(img)
}

describe('QuestionBlock — crop before a picture is added', () => {
  it("opens the crop step for the question's picture and uploads only on Use picture", () => {
    const { container, onUploadImage } = renderCard()
    const file = photo()
    fireEvent.change(fileInputs(container)[0], { target: { files: [file] } })
    expect(onUploadImage).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog', { name: 'Crop the picture for this question' })).toBeInTheDocument()
    loadPicture()
    fireEvent.click(screen.getByRole('button', { name: /use picture/i }))
    expect(onUploadImage).toHaveBeenCalledWith(file)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('Cancel uploads nothing', () => {
    const { container, onUploadImage } = renderCard()
    fireEvent.change(fileInputs(container)[0], { target: { files: [photo()] } })
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onUploadImage).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it("crops an answer option's picture for that option, without changing the correct answer", () => {
    const { container, onUploadOptionImage, onUpdateQuestion } = renderCard()
    const file = photo()
    // Option B's input.
    fireEvent.change(fileInputs(container)[2], { target: { files: [file] } })
    expect(onUploadOptionImage).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog', { name: 'Crop the picture for option B' })).toBeInTheDocument()
    loadPicture()
    fireEvent.click(screen.getByRole('button', { name: 'Square' }))
    fireEvent.click(screen.getByRole('button', { name: 'Free' }))
    fireEvent.click(screen.getByRole('button', { name: /whole picture/i }))
    fireEvent.click(screen.getByRole('button', { name: /use picture/i }))
    expect(onUploadOptionImage).toHaveBeenCalledWith(1, file)
    expect(onUpdateQuestion).not.toHaveBeenCalledWith('correctAnswer', expect.anything())
  })
})
