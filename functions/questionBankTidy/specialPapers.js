/**
 * The server's half of src/utils/specialPapers.js: Special Paper 1 and 2
 * questions are left out of the question bank's boxes and of the checker's
 * sweep. Nothing is deleted or changed, and false here and there brings them back.
 */
const SPECIAL_PAPERS_HIDDEN = true;

/** Is this bank row one the question bank does not show? */
const isHiddenFromBank = (row) => SPECIAL_PAPERS_HIDDEN && /^\s*special[\s_-]*papers?(?![a-z])/i.test(String((row && row.subject) || ""));
const notHidden = (rows) => rows.filter((row) => !isHiddenFromBank(row));

module.exports = {SPECIAL_PAPERS_HIDDEN, isHiddenFromBank, notHidden};
