import { useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import ConfirmDialog from './ConfirmDialog'
import { useUnsavedGuard } from '../hooks/useUnsavedGuard'

/**
 * Drop into any page that can lose work: `<LeaveGuard when={dirty} up="/admin/content" />`.
 * While `when` is true every way off the page asks first (links, the menus, the
 * browser's and phone's Back, closing the tab). `up` is where the page goes when
 * there is nothing behind it. A page's own button that leaves with `navigate()`
 * is not a link, so it must ask by itself, or be made a link.
 */
export default function LeaveGuard({
  when,
  up = '/admin',
  title = 'Leave without saving?',
  message = 'You have changes that are not saved. If you leave now they are lost.',
}) {
  const navigate = useNavigate()
  const goUp = useCallback(() => navigate(up, { replace: true }), [navigate, up])
  const { asking, stay, leave } = useUnsavedGuard({ dirty: Boolean(when), goUp })
  return (
    <ConfirmDialog
      open={asking}
      title={title}
      message={message}
      confirmLabel="Leave"
      cancelLabel="Stay here"
      emphasis="cancel"
      onConfirm={leave}
      onCancel={stay}
    />
  )
}
