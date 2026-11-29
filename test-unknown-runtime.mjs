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

if (failures.length) {
  console.log(`FAIL: unknown runtime suite (${failures.length} failed)`);
  process.exit(1);
}
console.log("PASS: unknown runtime suite");
