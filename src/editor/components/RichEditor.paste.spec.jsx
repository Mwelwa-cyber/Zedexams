/**
 * RichEditor's `onPastePlainText` hook, against the REAL Tiptap editor: the
 * handler gets the clipboard's plain text, and answering true stops the editor
 * inserting anything. The Quiz Editor relies on both to split a pasted
 * question into its boxes.
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, cleanup, waitFor } from '@testing-library/react'
import RichEditor from './RichEditor.jsx'

afterEach(cleanup)

async function mountEditor(props) {
  const onChange = vi.fn()
  const { container } = render(<RichEditor onChange={onChange} {...props} />)
  await waitFor(() => expect(container.querySelector('.ProseMirror')).not.toBeNull())
  return { dom: container.querySelector('.ProseMirror'), onChange }
}

function paste(dom, text) {
  const event = new Event('paste', { bubbles: true, cancelable: true })
  event.clipboardData = {
    getData: type => (type === 'text/plain' ? text : ''),
    files: [],
    items: [],
    types: ['text/plain'],
  }
  dom.dispatchEvent(event)
  return event
}

describe('RichEditor — onPastePlainText', () => {
  it('hands over the plain text and inserts nothing when the handler says it is handled', async () => {
    const onPastePlainText = vi.fn(() => true)
    const { dom, onChange } = await mountEditor({ onPastePlainText })

    const event = paste(dom, 'Which gas?\nA. Oxygen\nB. Nitrogen')

    expect(onPastePlainText).toHaveBeenCalledWith('Which gas?\nA. Oxygen\nB. Nitrogen')
    expect(event.defaultPrevented).toBe(true)
    expect(dom.textContent).toBe('')
    expect(onChange).not.toHaveBeenCalled()
  })

  it('pastes as usual when the handler declines', async () => {
    const onPastePlainText = vi.fn(() => false)
    const { dom } = await mountEditor({ onPastePlainText })

    paste(dom, 'Plants make food.')

    expect(onPastePlainText).toHaveBeenCalledWith('Plants make food.')
    expect(dom.textContent).toBe('Plants make food.')
  })

  it('pastes as usual with no handler at all', async () => {
    const { dom } = await mountEditor({})
    paste(dom, 'Plants make food.')
    expect(dom.textContent).toBe('Plants make food.')
  })
})
