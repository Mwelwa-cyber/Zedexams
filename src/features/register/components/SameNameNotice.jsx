/** Asked before a second set of marks with the same name in the same term. */

import Button from '../../../shared/components/Button'

export default function SameNameNotice({ record, term, saving, onOpen, onMakeAnother }) {
  return (
    <div role="alert" className="rounded-radius-md border border-amber-300 bg-amber-50 text-amber-900 px-3 py-2 text-sm">
      <p className="font-bold">This class already has “{record.title}”{term ? ` for ${term}` : ''}.</p>
      <div className="flex flex-wrap gap-2 mt-2">
        <Button size="sm" onClick={onOpen}>Open that one</Button>
        <Button size="sm" variant="secondary" loading={saving} onClick={onMakeAnother}>Make another</Button>
      </div>
    </div>
  )
}
