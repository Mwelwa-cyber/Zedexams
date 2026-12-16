"use strict";
const assert = require("node:assert/strict");
const {googleOnForLearners, mayUseCloudVoice, SPEECH_SWITCH_PATH} = require("./speechSwitchCore");

let passed = 0;
function ok(name, fn) { fn(); passed += 1; console.log(`  ✓ ${name}`); }

ok("no doc means Google stays on (behaviour before the switch)", () => {
  assert.equal(googleOnForLearners(null), true);
  assert.equal(googleOnForLearners({}), true);
});
ok("only an explicit false switches it off", () => {
  assert.equal(googleOnForLearners({googleForLearners: false}), false);
  assert.equal(googleOnForLearners({googleForLearners: true}), true);
  assert.equal(googleOnForLearners({googleForLearners: "false"}), true);
  assert.equal(googleOnForLearners({googleForLearners: 0}), true);
});
ok("switched off: learners refused, admins still served", () => {
  const off = {googleForLearners: false};
  assert.equal(mayUseCloudVoice(off, false), false);
  assert.equal(mayUseCloudVoice(off, true), true);
});
ok("switched on: everyone served", () => {
  assert.equal(mayUseCloudVoice({googleForLearners: true}, false), true);
  assert.equal(mayUseCloudVoice(null, false), true);
});
ok("the switch lives under settings, which only admins can write", () => {
  assert.equal(SPEECH_SWITCH_PATH, "settings/speech");
});
console.log(`speechSwitchCore: ${passed} passed`);
