/**
 * Re-export only. The rule lives in `functions/shared/assessment` because the
 * export callables apply it too.
 *
 * DO NOT ADD A RULE HERE — the server would never see it.
 */
export {
  UNSUPPORTED_CONTENT,
  assessServerExportSupport,
  fitsServerPdfFont,
} from '../../functions/shared/assessment/serverExportSupportCore.js'
