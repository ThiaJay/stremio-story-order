// Unknown runtimes must stay unknown. TVmaze can report an episode runtime as null. All data here is synthetic.
import assert from "node:assert/strict";
import { parseRuntimeMinutes, planStoryOrder, upstreamFallbackCandidates } from "./story-order.js";

const nowMs = Date.parse("2026-01-01T00:00:00Z");
const regular = (episode, runtime, released) => ({ id: `show:1:${episode}`, season: 1, episode, number: episode, released, runtime, title: `Chapter ${episode}` });
const special = (title, runtime, released) => ({ id: "show:0:1", season: 0, episode: 1, number: 1, title, runtime, released });
const provider = (name, runtime, airdate, type) => ({ id: 77, name, runtime, airdate, season: 1, number: null, type });

const failures = [];
function check(name, fn) {
  try { fn(); console.log(`ok - ${name}`); }
  catch (error) { failures.push(name); console.log(`not ok - ${name}`); }
}

check("a missing or blank runtime is unknown, not zero minutes", () => {
  for (const value of [null, undefined, "", "   "]) assert.equal(parseRuntimeMinutes(value), null, `value ${JSON.stringify(value)}`);
});

check("known runtimes still parse, including a real zero", () => {
  assert.equal(parseRuntimeMinutes(0), 0);
  assert.equal(parseRuntimeMinutes(55), 55);
  assert.equal(parseRuntimeMinutes("55"), 55);
  assert.equal(parseRuntimeMinutes("55 min"), 55);
  assert.equal(parseRuntimeMinutes("1h 30m"), 90);
});

const episodes = [regular(1, 60, "2020-01-01"), regular(2, 60, "2020-01-15")];

for (const [label, providerRuntime, videoRuntime] of [["null from the provider only", null, 60], ["unknown from both sources", null, undefined]]) {
  check(`a significant special is not dropped as a short when its runtime is ${label}`, () => {
    const videos = [...episodes, special("Holiday Story", videoRuntime, "2020-01-08")];
    const plan = planStoryOrder(videos, [provider("Holiday Story", providerRuntime, "2020-01-08", "significant_special")],
      { order: { upstreamFallback: false }, nowMs });
    assert.deepEqual(plan.ids, ["show:1:1", "show:0:1", "show:1:2"]);
  });
}

check("two unknown runtimes are not evidence that an undated episode matches", () => {
  const videos = [...episodes, special("Holiday Story", null, undefined)];
  const plan = planStoryOrder(videos, [provider("Holiday Story", null, undefined, "regular")], { nowMs });
  assert.deepEqual(plan.inserted, []);
});

check("unknown regular runtimes do not lower the full length threshold", () => {
  const videos = [regular(1, 60), regular(2, 60), regular(3, null), regular(4, null), regular(5, ""), special("Side Story", 25, "2020-01-08")];
  assert.deepEqual(upstreamFallbackCandidates(videos, {}, nowMs), []);
});

check("a special with a short form title and unknown runtime is still excluded", () => {
  const videos = [...episodes, special("Holiday Minisode", null, "2020-01-08")];
  const plan = planStoryOrder(videos, [provider("Holiday Minisode", null, "2020-01-08", "significant_special")], { nowMs });
  assert.deepEqual(plan.inserted, []);
});

const weakTitle = "Holiday Adventure Tale";
const inserted = (videoTitle, videoRuntime, providerRuntime, type, order) => planStoryOrder(
  [...episodes, special(videoTitle, videoRuntime, "2020-01-08")],
  [provider("Holiday Story", providerRuntime, "2020-01-08", type)],
  { order: { upstreamFallback: false, ...order }, nowMs }).inserted.map(item => item.id);

check("unknown length with a weak title match and a matching date is not inserted by default", () => {
  assert.deepEqual(inserted(weakTitle, undefined, null, "significant_special", {}), []);
});

check("unknown length does not let a weak insignificant special past the significant short form setting", () => {
  assert.deepEqual(inserted(weakTitle, null, null, "insignificant_special", { shortForm: "significant", includeInsignificant: true }), []);
});

check("a weak title match is still accepted when a known runtime shows full length", () => {
  assert.deepEqual(inserted(weakTitle, 60, null, "significant_special", {}), ["show:0:1"]);
});

check("a weak title match of unknown length is still accepted where short forms are admitted", () => {
  for (const shortForm of ["all", "significant"]) {
    assert.deepEqual(inserted(weakTitle, null, null, "significant_special", { shortForm }), ["show:0:1"], shortForm);
  }
});

for (const shortForm of ["all", "significant"]) {
  check(`turning full length off does not exclude an unknown length special when short form is ${shortForm}`, () => {
    assert.deepEqual(inserted("Holiday Story", null, null, "significant_special", { fullLength: false, shortForm }), ["show:0:1"]);
  });
}

check("turning full length off still excludes known full length and default short form exclusion", () => {
  assert.deepEqual(inserted("Holiday Story", 60, 60, "significant_special", { fullLength: false, shortForm: "all" }), []);
  assert.deepEqual(inserted("Holiday Story", null, null, "significant_special", { fullLength: false }), []);
});

check("omitted runtimes from both sources keep the earlier weak title decision", () => {
  assert.deepEqual(inserted(weakTitle, undefined, undefined, "significant_special", {}), ["show:0:1"]);
  assert.deepEqual(inserted(weakTitle, undefined, undefined, "insignificant_special", { shortForm: "significant", includeInsignificant: true }), ["show:0:1"]);
});

check("turning full length off excludes a known full length video and an omitted provider runtime", () => {
  for (const providerRuntime of [undefined, null, ""]) {
    assert.deepEqual(inserted("Holiday Story", 60, providerRuntime, "significant_special", { fullLength: false, shortForm: "all" }), [], String(providerRuntime));
  }
  assert.deepEqual(inserted("Holiday Story", undefined, undefined, "significant_special", { fullLength: false, shortForm: "all" }), []);
});

if (failures.length) {
  console.log(`FAIL: unknown runtime suite (${failures.length} failed)`);
  process.exit(1);
}
console.log("PASS: unknown runtime suite");
