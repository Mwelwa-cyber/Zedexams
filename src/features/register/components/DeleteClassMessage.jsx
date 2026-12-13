/**
 * The wording of the permanent "Delete class" confirm, shared by the class
 * page and the archived-classes list so both promise the same thing.
 */
export default function DeleteClassMessage() {
  return (
    <>
      This permanently deletes the class with its learner list, SBA and other
      marks, and attendance register. <strong>This can&apos;t be undone.</strong>{' '}
      Papers and documents saved in your library stay. To keep the class for
      your records instead, archive it.
    </>
  )
}
