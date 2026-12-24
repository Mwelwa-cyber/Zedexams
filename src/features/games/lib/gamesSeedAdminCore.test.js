/**
 * gamesSeedAdminCore — the Games Seed Importer's rules, under plain `node`.
 *
 * The two that matter most are at the top. "Clear" used to mean "unselect"
 * on a screen with no destructive action; the moment permanent deletion
 * exists beside it, a button whose label reads as "clear the games" is a
 * catastrophe waiting for one tired click. And a selection mixing live
 * games with not-imported ones must not let either action silently act on
 * half of it — so the partition is a function with a test, not an `if`
 * inside a handler.
 *
 * Run: npm run test:games-seed-admin
 */
import assert from 'node:assert/strict'
import {
  DELETION_PLAN,
  NEVER_UPDATED_FIELDS,
  STATUS,
  STATUS_LABEL,
  TYPE_TO_CONFIRM_THRESHOLD,
  buildRows,
  deleteConfirmCopy,
  describeChanges,
  describeOne,
  describeReason,
  describeSummary,
  filterRows,
  isFirestoreRow,
  isImportableRow,
  isRestorableRow,
  isUpdatableRow,
  matchesSearch,
  needsTypedConfirmation,
  partitionSelection,
  resolveStatus,
  seedChanges,
  selectMissingIds,
  stableText,
  summariseResults,
  typeLabel,
  typedConfirmationAccepted,
  updateConfirmCopy,
} from './gamesSeedAdminCore.js'

const SEED = [
  { id: 'math_a_g4', title: 'Fraction Match', subject: 'mathematics', grade: 4, type: 'timed_quiz' },
  { id: 'eng_b_g4', title: 'Punctuation Pro', subject: 'english', grade: 4, type: 'punctuation' },
  { id: 'sci_c_g5', title: 'Digestive System Quest', subject: 'science', grade: 5, type: 'timed_quiz' },
]

/* ── statuses ──────────────────────────────────────────────────────── */

// The three real states. "Live in Firestore" used to be printed for a
// deactivated game too, which is the status lying about the one thing an
// admin came here to check.
assert.equal(resolveStatus({ inSeed: true, doc: { active: true }, existing: {} }), STATUS.LIVE)
assert.equal(resolveStatus({ inSeed: true, doc: { active: false }, existing: {} }), STATUS.INACTIVE)
assert.equal(resolveStatus({ inSeed: true, doc: null, existing: {} }), STATUS.NOT_IMPORTED)

// A doc with no `active` field is live — that is how `listGames` reads it
// (`active !== false`), and the importer must not disagree with the query
// learners are served by.
assert.equal(resolveStatus({ inSeed: true, doc: {}, existing: {} }), STATUS.LIVE)

// A FAILED or not-yet-finished read is not "Not imported". Reporting it as
// one would put 47 games one click away from being written over 47 live
// ones.
assert.equal(resolveStatus({ inSeed: true, doc: null, existing: null }), STATUS.UNKNOWN)
assert.equal(resolveStatus({ inSeed: true, doc: null, existing: undefined }), STATUS.UNKNOWN)

assert.equal(STATUS_LABEL[STATUS.LIVE], 'On')
assert.equal(STATUS_LABEL[STATUS.INACTIVE], 'Off')
assert.equal(STATUS_LABEL[STATUS.NOT_IMPORTED], 'Not added')

/* ── buildRows ─────────────────────────────────────────────────────── */

{
  const rows = buildRows({
    seed: SEED,
    existing: {
      math_a_g4: { title: 'Fraction Match', active: true, grade: 4, subject: 'mathematics', type: 'timed_quiz' },
      eng_b_g4: { title: 'Punctuation Pro', active: false, grade: 4, subject: 'english', type: 'punctuation' },
      // In Firestore, NOT in the seed — hand-written by an admin, or a seed
      // entry since removed from the bundle. The old screen listed the seed
      // and only the seed, so this game was invisible on the one page that
      // exists to manage games: it could not be deactivated or deleted.
      hand_made_g6: { title: 'Hand Made', active: true, grade: 6, subject: 'science', type: 'timed_quiz' },
    },
  })

  assert.equal(rows.length, 4, 'three seed entries plus the Firestore-only game')
  assert.deepEqual(rows.map((r) => r.status), [
    STATUS.LIVE, STATUS.INACTIVE, STATUS.NOT_IMPORTED, STATUS.LIVE,
  ])
  // Seed order is curated (grade bands, then grade) — it survives.
  assert.deepEqual(rows.slice(0, 3).map((r) => r.id), SEED.map((s) => s.id))

  const orphan = rows.find((r) => r.id === 'hand_made_g6')
  assert.equal(orphan.inSeed, false)
  assert.equal(orphan.seed, null, 'nothing to import it FROM — it exists only in Firestore')
  assert.equal(isImportableRow(orphan), false)
  assert.equal(isFirestoreRow(orphan), true, 'but it can still be deactivated and deleted')

  // A row carries its seed entry so the importer writes the CURATED
  // definition rather than something reconstructed from the row.
  assert.equal(rows[0].seed, SEED[0])
}

// A failed read produces rows that no action applies to, rather than rows
// that look importable.
{
  const rows = buildRows({ seed: SEED, existing: null })
  assert.equal(rows.length, 3)
  assert.ok(rows.every((r) => r.status === STATUS.UNKNOWN))
  assert.equal(selectMissingIds(rows).length, 0, 'nothing is importable while the live state is unknown')
  assert.equal(rows.filter(isFirestoreRow).length, 0, 'and nothing is deletable')
}

/* ── a DELETED game leaves the list ────────────────────────────────── */

{
  // The complaint this answers, in one test: an admin deleted a game and
  // still found it sitting in the list. It read "Not imported", which is
  // true of the seed entry and useless to the person who just deleted it.
  const rows = buildRows({
    seed: SEED,
    existing: { math_a_g4: { active: true } },
    deletedIds: new Set(['eng_b_g4']),
  })

  const deleted = rows.find((r) => r.id === 'eng_b_g4')
  assert.equal(deleted.status, STATUS.DELETED)
  assert.equal(STATUS_LABEL[STATUS.DELETED], 'Deleted')

  // Gone from every view except the Deleted one — including 'all', which
  // means "all the games you manage", not "everything that ever existed".
  for (const status of ['all', STATUS.LIVE, STATUS.INACTIVE, STATUS.NOT_IMPORTED]) {
    assert.ok(
      !filterRows(rows, { status }).some((r) => r.id === 'eng_b_g4'),
      `a deleted game must not appear under ${status}`,
    )
  }
  assert.deepEqual(
    filterRows(rows, { status: STATUS.DELETED }).map((r) => r.id),
    ['eng_b_g4'],
    'and it must be findable on the Deleted tab, or deleting would be a black hole',
  )

  // Still in the DATA. Hiding it from the list is a rendering decision;
  // dropping it from buildRows would make restoring it impossible.
  assert.equal(rows.length, SEED.length)

  // It is not importable — "Select missing" and "Import selected" must not
  // silently resurrect something an admin deleted on purpose.
  assert.equal(isImportableRow(deleted), false)
  assert.ok(!selectMissingIds(rows).includes('eng_b_g4'))
  // It is not deletable either: there is nothing left to delete.
  assert.equal(isFirestoreRow(deleted), false)
  // It IS restorable, deliberately and by a differently-named action.
  assert.equal(isRestorableRow(deleted), true)
  assert.equal(isRestorableRow(rows.find((r) => r.id === 'sci_c_g5')), false, 'never-imported is not "restore"')

  const p = partitionSelection({ rows, selectedIds: ['eng_b_g4', 'sci_c_g5'] })
  assert.deepEqual(p.restorable.map((r) => r.id), ['eng_b_g4'])
  assert.deepEqual(p.importable.map((r) => r.id), ['sci_c_g5'])
  assert.equal(p.unknown.length, 0, 'a deleted row is classified, not left unexplained')
}

// A LIVE document wins over a stale tombstone. Re-importing clears the
// tombstone in the same transaction, but if that read were ever stale the
// honest answer is what the games collection says right now — otherwise a
// restored game would keep reading Deleted while learners could play it.
{
  const rows = buildRows({
    seed: SEED,
    existing: { math_a_g4: { active: true }, eng_b_g4: { active: false } },
    deletedIds: new Set(['math_a_g4', 'eng_b_g4']),
  })
  assert.equal(rows.find((r) => r.id === 'math_a_g4').status, STATUS.LIVE)
  assert.equal(rows.find((r) => r.id === 'eng_b_g4').status, STATUS.INACTIVE)
}

// No tombstone list at all (an older page, or a failed read handled
// upstream) behaves exactly as before: nothing is deleted.
{
  const rows = buildRows({ seed: SEED, existing: {} })
  assert.ok(rows.every((r) => r.status === STATUS.NOT_IMPORTED))
  assert.equal(filterRows(rows, { status: 'all' }).length, SEED.length)
}

/* ── Select missing ────────────────────────────────────────────────── */

{
  const rows = buildRows({
    seed: SEED,
    existing: {
      math_a_g4: { active: true },
      eng_b_g4: { active: false },
    },
  })
  const missing = selectMissingIds(rows)
  assert.deepEqual(missing, ['sci_c_g5'], 'only the seed entry with no Firestore record')
  assert.ok(!missing.includes('math_a_g4'), 'never an already-live game')
  // An INACTIVE game is not "missing". Importing over it would silently
  // re-activate it — a decision an admin makes on purpose, never as a side
  // effect of a convenience button.
  assert.ok(!missing.includes('eng_b_g4'), 'never an inactive game')
}

/* ── filters + search ──────────────────────────────────────────────── */

{
  const rows = buildRows({ seed: SEED, existing: { math_a_g4: { active: true } } })

  assert.equal(filterRows(rows, {}).length, 3, 'no filter is not a filter')
  assert.deepEqual(filterRows(rows, { status: STATUS.LIVE }).map((r) => r.id), ['math_a_g4'])
  assert.deepEqual(filterRows(rows, { grade: 5 }).map((r) => r.id), ['sci_c_g5'])
  assert.deepEqual(filterRows(rows, { grade: '5' }).map((r) => r.id), ['sci_c_g5'], 'a select gives strings')
  assert.deepEqual(filterRows(rows, { subject: 'english' }).map((r) => r.id), ['eng_b_g4'])
  assert.deepEqual(filterRows(rows, { type: 'punctuation' }).map((r) => r.id), ['eng_b_g4'])

  // Search is the thing an admin reaches for to manage ONE game out of 47.
  assert.deepEqual(filterRows(rows, { search: 'punctuation pro' }).map((r) => r.id), ['eng_b_g4'])
  assert.deepEqual(filterRows(rows, { search: 'DIGESTIVE' }).map((r) => r.id), ['sci_c_g5'], 'case-insensitive')
  assert.deepEqual(filterRows(rows, { search: '  match ' }).map((r) => r.id), ['math_a_g4'], 'trimmed, substring')
  // The id is what appears in a URL, a log line and the Firestore console —
  // which is what an admin has in hand when they come here to delete one.
  assert.deepEqual(filterRows(rows, { search: 'sci_c' }).map((r) => r.id), ['sci_c_g5'])
  assert.equal(filterRows(rows, { search: 'nothing here' }).length, 0)

  // Filters are AND-ed.
  assert.equal(filterRows(rows, { grade: 4, subject: 'science' }).length, 0)

  assert.equal(matchesSearch({ title: 'A', id: 'b' }, ''), true, 'an empty box filters nothing')
  assert.equal(matchesSearch({ title: 'A', id: 'b' }, '   '), true)
}

/* ── partitionSelection: the mixed-selection rule ──────────────────── */

{
  const rows = buildRows({
    seed: SEED,
    existing: {
      math_a_g4: { active: true },
      eng_b_g4: { active: false },
    },
  })
  const p = partitionSelection({ rows, selectedIds: ['math_a_g4', 'eng_b_g4', 'sci_c_g5'] })

  assert.equal(p.total, 3)
  assert.deepEqual(p.importable.map((r) => r.id), ['sci_c_g5'])
  // An INACTIVE game is deletable. "Deactivated" is not a lesser state that
  // has to be walked back before it can be removed.
  assert.deepEqual(p.deletable.map((r) => r.id), ['math_a_g4', 'eng_b_g4'])
  assert.equal(p.mixed, true, 'the screen must SAY the selection is mixed')
  assert.equal(p.unknown.length, 0)

  // Every selected id lands in exactly one bucket — this is what stops an
  // action silently ignoring half a selection.
  assert.equal(p.importable.length + p.deletable.length + p.unknown.length, p.total)
}

// A selection that is entirely one kind is not "mixed".
{
  const rows = buildRows({ seed: SEED, existing: {} })
  const p = partitionSelection({ rows, selectedIds: ['math_a_g4', 'eng_b_g4'] })
  assert.equal(p.mixed, false)
  assert.equal(p.deletable.length, 0)
  assert.equal(p.importable.length, 2)
}

// A selected id that is no longer a row (deleted in another tab, then
// refreshed) is neither importable nor deletable — and is reported.
{
  const rows = buildRows({ seed: SEED, existing: {} })
  const p = partitionSelection({ rows, selectedIds: ['ghost_game'] })
  assert.deepEqual(p.unknown, ['ghost_game'])
  assert.equal(p.importable.length + p.deletable.length, 0)
}

// Selection SURVIVES filtering — and the rows it can no longer see are
// counted, because an admin about to delete 12 games while looking at 1
// row is entitled to be told.
{
  const rows = buildRows({ seed: SEED, existing: { math_a_g4: { active: true } } })
  const visible = filterRows(rows, { grade: 5 })
  const p = partitionSelection({ rows, visibleRows: visible, selectedIds: ['math_a_g4', 'sci_c_g5'] })
  assert.deepEqual(p.hidden.map((r) => r.id), ['math_a_g4'])
  assert.equal(p.deletable.length, 1, 'a hidden selection is still acted on — so it is named')
}

/* ── confirmation ──────────────────────────────────────────────────── */

{
  const one = deleteConfirmCopy([{ id: 'a', title: 'Fraction Match', inSeed: true }])
  assert.equal(one.title, 'Delete this game?')
  assert.match(one.body, /no longer be able to play/)
  // A game that came with the app can be brought back, so the box must not say
  // "cannot be undone"; one written by hand cannot, so it must.
  assert.match(one.note, /bring back/)
  assert.doesNotMatch(one.note, /cannot be undone/)
  const handMade = deleteConfirmCopy([{ id: 'x', title: 'My own game', inSeed: false }])
  assert.match(handMade.note, /cannot be undone/)
  const both = deleteConfirmCopy([{ id: 'a', title: 'A', inSeed: true }, { id: 'x', title: 'X', inSeed: false }])
  assert.match(both.note, /1 of them/)

  const three = deleteConfirmCopy([
    { id: 'a', title: 'A' }, { id: 'b', title: 'B' }, { id: 'c', title: 'C' },
  ])
  // The count in the heading is the count of rows handed in. A dialog that
  // says "3 games" while deleting 12 is worse than no dialog.
  assert.equal(three.title, 'Delete 3 games?')
  assert.match(three.body, /these 3 games/)
  assert.deepEqual(three.names, ['A', 'B', 'C'])
  assert.equal(three.more, 0)

  const many = deleteConfirmCopy(Array.from({ length: 9 }, (_, i) => ({ id: `g${i}`, title: `G${i}` })))
  assert.equal(many.names.length, 4)
  assert.equal(many.more, 5, 'a long list is summarised, never truncated silently')
  assert.match(many.note, /Learner scores/, 'the dialog states what is NOT deleted')
}

// Type-to-confirm is for the shape of a mistake — a stale Select all, a
// forgotten filter — not for a routine one-game tidy-up.
assert.equal(needsTypedConfirmation(1), false)
assert.equal(needsTypedConfirmation(TYPE_TO_CONFIRM_THRESHOLD - 1), false)
assert.equal(needsTypedConfirmation(TYPE_TO_CONFIRM_THRESHOLD), true)
assert.equal(needsTypedConfirmation(47), true)

assert.equal(typedConfirmationAccepted('DELETE'), true)
assert.equal(typedConfirmationAccepted(' delete '), true, 'case and padding are not the test')
assert.equal(typedConfirmationAccepted('DELET'), false)
assert.equal(typedConfirmationAccepted(''), false)
assert.equal(typedConfirmationAccepted(null), false)

/* ── results ───────────────────────────────────────────────────────── */

{
  // "Nothing happened" has two meanings and they are not the same: skipped
  // is a no-op that is fine, failed is a refused write that is not.
  // Collapsing them is how a permission error reads as success.
  const s = summariseResults([
    { outcome: 'ok' }, { outcome: 'ok' }, { outcome: 'skipped' }, { outcome: 'failed' },
  ])
  assert.deepEqual(s, { ok: 2, skipped: 1, failed: 1, total: 4 })

  assert.deepEqual(describeSummary('import', s), ['2 added', '1 already there', '1 failed'])
  assert.deepEqual(describeSummary('delete', s), ['2 deleted', '1 already gone', '1 failed'])

  // An unrecognised outcome counts as a failure. Silence is not success.
  assert.deepEqual(
    summariseResults([{}, { outcome: 'weird' }, null]),
    { ok: 0, skipped: 0, failed: 3, total: 3 },
  )
  assert.deepEqual(summariseResults([]), { ok: 0, skipped: 0, failed: 0, total: 0 })
}

{
  // No code words reach the screen, whatever the service or the game says.
  assert.equal(typeLabel('memory_match'), 'Matching pairs')
  assert.equal(typeLabel('some_new_kind'), 'Some new kind')
  for (const reason of ['already_exists', 'permission-denied', 'unavailable', 'invalid_fraction_content (3)', 'no_id', undefined]) {
    const words = describeReason({ reason })
    assert.ok(words.length > 5 && !/[_()]|denied/.test(words), `plain words for ${reason}`)
  }
  assert.equal(describeOne('off', { outcome: 'ok', title: 'Percent Power' }), 'Percent Power is off. Learners cannot see it.')
  assert.match(describeOne('off', { outcome: 'failed', title: 'Percent Power', reason: 'unavailable' }), /^Percent Power: Not done/)
}

/* ── the deletion plan ─────────────────────────────────────────────── */

{
  const removed = DELETION_PLAN.removes.map((r) => r.path)
  assert.deepEqual(removed, ['games/{gameId}', 'leaderboards/{gameId}'])
  assert.deepEqual(DELETION_PLAN.writes.map((r) => r.path), ['gameTombstones/{gameId}'])

  const preserved = DELETION_PLAN.preserves.map((r) => r.path)
  // The load-bearing line of this whole change. A `scores` row is a
  // learner's own result AND a public leaderboard row; deleting a game is
  // an editorial decision about the catalogue, not a statement that a child
  // did not play. Cascading into these would rewrite every leaderboard,
  // every XP total (the hub sums the last 40 rows) and every personal best,
  // irreversibly.
  for (const path of ['scores/*', 'badges/{uid}', 'learner_profiles/{uid}', 'matches/*']) {
    assert.ok(preserved.includes(path), `${path} must be preserved`)
    assert.ok(!removed.includes(path), `${path} must never be cascade-deleted`)
  }
  // Every entry says WHY, so the plan reads as decisions rather than as a
  // list of paths someone happened to think of.
  for (const entry of [...DELETION_PLAN.removes, ...DELETION_PLAN.writes, ...DELETION_PLAN.preserves]) {
    assert.ok(entry.why && entry.why.length > 20, `${entry.path} needs a reason`)
  }
}

/* ── updating a live game from the app's copy ───────────────────────── */

{
  const seedGame = {
    id: 'eng_grammar_g7',
    title: 'Grammar & Meaning',
    subject: 'english',
    grade: 7,
    type: 'timed_quiz',
    description: 'Tenses, word classes and meanings.',
    points: 15,
    active: true,
    questions: [{ question: 'Plural of crisis?', options: ['crises', 'crisis'], answer: 'crises' }],
  }
  // The live record as Firestore hands it back: the same content with its
  // keys in another order, plus the fields only a stored record has.
  const sameLive = {
    questions: [{ answer: 'crises', options: ['crises', 'crisis'], question: 'Plural of crisis?' }],
    points: 15,
    type: 'timed_quiz',
    grade: 7,
    subject: 'english',
    title: 'Grammar & Meaning',
    description: 'Tenses, word classes and meanings.',
    active: true,
    createdAt: { seconds: 1 },
    createdBy: 'admin-1',
    updatedAt: { seconds: 2 },
  }

  assert.equal(stableText({ b: 1, a: [2, { d: 3, c: 4 }] }), stableText({ a: [2, { c: 4, d: 3 }], b: 1 }),
    'key order is not a difference')
  assert.notEqual(stableText(['a', 'b']), stableText(['b', 'a']), 'the order of a list IS a difference')

  assert.deepEqual(seedChanges(seedGame, sameLive), [],
    'a live record that matches the app\'s copy has nothing to update')
  assert.deepEqual(
    seedChanges(seedGame, { ...sameLive, description: 'Tenses, word classes and meanings — before the clock runs out.' }),
    ['description'],
    'a reworded description is the one field that differs',
  )
  assert.deepEqual(
    seedChanges(seedGame, { ...sameLive, description: 'old', questions: [] }),
    ['description', 'questions'],
    'differences come back in the seed\'s own order',
  )

  // The on/off switch belongs to the admin, not to the seed.
  assert.ok(NEVER_UPDATED_FIELDS.includes('active') && NEVER_UPDATED_FIELDS.includes('id'))
  assert.deepEqual(seedChanges(seedGame, { ...sameLive, active: false }), [],
    'a deactivated game is not "out of date", so an update can never switch it back on')
  assert.deepEqual(seedChanges(seedGame, { ...sameLive, extra: 'added by hand' }), [],
    'a field only the live record has is never a difference')

  // Nothing to compare against is never "everything differs".
  assert.deepEqual(seedChanges(seedGame, undefined), [])
  assert.deepEqual(seedChanges(seedGame, null), [])
  assert.deepEqual(seedChanges(null, sameLive), [])

  assert.equal(describeChanges(['description']), 'description')
  assert.equal(describeChanges(['description', 'questions']), 'description and questions')
  assert.equal(describeChanges(['title', 'description', 'cbc_topic']), 'title, description and topic')

  /* rows carry what an update would write */
  const stale = { ...sameLive, description: 'old words' }
  const rows = buildRows({
    seed: [seedGame, { id: 'other_g7', title: 'Other', subject: 'english', grade: 7, type: 'timed_quiz' }],
    existing: {
      eng_grammar_g7: { id: 'eng_grammar_g7', title: 'Grammar & Meaning', active: true, data: stale },
      hand_made: { id: 'hand_made', title: 'Hand made', active: true, data: { title: 'Hand made' } },
    },
  })
  const byId = Object.fromEntries(rows.map((r) => [r.id, r]))
  assert.deepEqual(byId.eng_grammar_g7.changes, ['description'])
  assert.equal(isUpdatableRow(byId.eng_grammar_g7), true, 'a live seed game behind the app\'s copy can be updated')
  assert.equal(isUpdatableRow(byId.other_g7), false, 'a game that is not imported is imported, not updated')
  assert.equal(isUpdatableRow(byId.hand_made), false, 'a game with no copy in the app has nothing to update from')

  const inactive = buildRows({
    seed: [seedGame],
    existing: { eng_grammar_g7: { id: 'eng_grammar_g7', active: false, data: { ...stale, active: false } } },
  })[0]
  assert.equal(inactive.status, STATUS.INACTIVE)
  assert.equal(isUpdatableRow(inactive), true, 'a deactivated game can be updated too')
  assert.ok(!inactive.changes.includes('active'), 'and the update does not include switching it on')

  const unread = buildRows({
    seed: [seedGame],
    existing: { eng_grammar_g7: { id: 'eng_grammar_g7', active: true } },
  })[0]
  assert.equal(isUpdatableRow(unread), false, 'a live game whose data was not read is never offered an update')

  const upToDate = buildRows({
    seed: [seedGame],
    existing: { eng_grammar_g7: { id: 'eng_grammar_g7', active: true, data: sameLive } },
  })[0]
  assert.equal(isUpdatableRow(upToDate), false, 'a game already up to date is not offered one either')

  /* the confirmation names the game and the fields */
  const copy = updateConfirmCopy(byId.eng_grammar_g7)
  assert.ok(copy.title.includes('Grammar & Meaning'))
  assert.ok(copy.body.includes('description') && !copy.body.includes('questions'),
    'the body names exactly what will be replaced')
  assert.ok(/Nothing is deleted/.test(copy.note))

  assert.deepEqual(describeSummary('update', { ok: 1, skipped: 0, failed: 0 }),
    ['1 updated', '0 already up to date', '0 failed'])
}

console.log('  ok  gamesSeedAdminCore')
