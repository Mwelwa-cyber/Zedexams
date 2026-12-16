/**
 * The learner switch for Google Cloud TTS — pure decisions, no I/O.
 *
 * `settings/speech.googleForLearners` is set from /admin/voice. When it is
 * false, /api/tts refuses learners and teachers (they hear the phone's own
 * voice, or a pre-recorded file where one exists), while admins can still use
 * Google to test and compare voices. Nothing is deleted: the voice list, the
 * cache and the endpoint all stay as they are, so switching it back on is one
 * tap.
 *
 * A MISSING doc or field means ON. That is how the site behaved before the
 * switch existed, so deploying this changes nothing until an admin flips it.
 */

"use strict";

const SPEECH_SWITCH_PATH = "settings/speech";

/** True unless an admin has explicitly switched Google off for learners. */
function googleOnForLearners(doc) {
  return !(doc && doc.googleForLearners === false);
}

/**
 * May this caller be served a Google synthesis right now?
 * @param {object|null} doc    settings/speech data (null when absent)
 * @param {boolean} isAdmin    whether the caller is admin / superAdmin
 */
function mayUseCloudVoice(doc, isAdmin) {
  return googleOnForLearners(doc) || Boolean(isAdmin);
}

module.exports = {SPEECH_SWITCH_PATH, googleOnForLearners, mayUseCloudVoice};
