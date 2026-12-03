import assert from "node:assert/strict";
import { prepareTvWatchedAction, confirmTvWatchedAction, createTvOneShotConfirmation } from "./src-android-tv-watched-actions.mjs";

const meta = {
  id: "tt1234567", type: "series",
  videos: [
    { id: "tt1234567:1:1", season: 1, episode: 1, released: "2025-01-01T00:00:00Z" },
    { id: "tt1234567:1:2", season: 1, episode: 2, released: "2025-01-08T00:00:00Z" },
    { id: "tt1234567:2:1", season: 2, episode: 1, released: "2025-02-01T00:00:00Z" },
    { id: "tt1234567:2:2", season: 2, episode: 2, released: "2025-02-08T00:00:00Z" },
    { id: "tt1234567:3:1", season: 3, episode: 1, released: "2035-01-01T00:00:00Z" },
    { id: "tt1234567:0:1", season: 0, episode: 1, released: "2024-12-01T00:00:00Z" }
  ],
  behaviorHints: {
    storyOrderVersion: 1,
    storyOrder: [
      "tt1234567:1:1", "tt1234567:1:2", "tt1234567:2:1",
      "tt1234567:2:2", "tt1234567:3:1"
    ]
  }
};
const inputs = {
  meta, expectedMetaId: meta.id, metaReady: true, libraryReady: true,
  accountFingerprint: "a".repeat(64), libraryItemFingerprint: "b".repeat(64),
  scope: "series", isWatched: true, now: "2026-10-12T12:00:00Z"
};
const before = structuredClone(meta);
const title = prepareTvWatchedAction(inputs);
assert.ok(title);
assert.equal(title.selectedIds.length, 4, "future episode and ancillary special excluded");
assert.deepEqual(title.action,
  { action: "MetaDetails", args: { action: "MarkAsWatched", args: true } });
assert.equal(confirmTvWatchedAction(title, inputs, {
  remoteKey: "DPAD_DOWN", focused: true, fingerprint: title.fingerprint
}), null, "focus navigation may not mutate watched state");
assert.equal(confirmTvWatchedAction(title, inputs, {
  remoteKey: "ENTER", focused: false, fingerprint: title.fingerprint
}), null);
assert.equal(confirmTvWatchedAction(title, inputs, {
  remoteKey: "DPAD_CENTER", focused: true, fingerprint: "wrong"
}), null);
assert.deepEqual(confirmTvWatchedAction(title, inputs, {
  remoteKey: "DPAD_CENTER", focused: true, fingerprint: title.fingerprint
}), title.action);

const seasonInputs = { ...inputs, scope: "season", season: 2 };
const season = prepareTvWatchedAction(seasonInputs);
assert.equal(season.selectedIds.length, 2);
assert.deepEqual(season.action,
  { action: "MetaDetails", args: { action: "MarkSeasonAsWatched", args: [2, true] } });
assert.deepEqual(confirmTvWatchedAction(season, seasonInputs, {
  remoteKey: "ENTER", focused: true, fingerprint: season.fingerprint
}), season.action);
assert.equal(prepareTvWatchedAction({ ...seasonInputs, season: 3, isWatched: false }), null,
  "Core's season unwatched action also includes future episodes and must fail closed");
assert.equal(prepareTvWatchedAction({ ...seasonInputs, season: 3 }), null,
  "Core's existing season action would wrongly include future episodes");
assert.equal(prepareTvWatchedAction({ ...seasonInputs, season: 0 }), null);
assert.equal(prepareTvWatchedAction({ ...seasonInputs, season: 99 }), null);
assert.equal(prepareTvWatchedAction({ ...seasonInputs, season: 2.5 }), null);
assert.equal(prepareTvWatchedAction({ ...seasonInputs, scope: "storyOrder" }), null);
assert.equal(prepareTvWatchedAction({ ...seasonInputs, metaReady: false }), null);
assert.equal(prepareTvWatchedAction({ ...seasonInputs, libraryReady: false }), null);
assert.equal(prepareTvWatchedAction({ ...seasonInputs, accountFingerprint: undefined }), null);
assert.equal(prepareTvWatchedAction({ ...seasonInputs, libraryItemFingerprint: "unverified" }), null);
assert.equal(confirmTvWatchedAction(season, {
  ...seasonInputs, accountFingerprint: "c".repeat(64)
}, {
  remoteKey: "ENTER", focused: true, fingerprint: season.fingerprint
}), null, "account switch between confirmation and action must fail closed");
assert.equal(confirmTvWatchedAction(season, {
  ...seasonInputs, libraryItemFingerprint: "d".repeat(64)
}, {
  remoteKey: "ENTER", focused: true, fingerprint: season.fingerprint
}), null, "watched state drift between confirmation and action must fail closed");
assert.equal(prepareTvWatchedAction({ ...seasonInputs, expectedMetaId: "tt9999" }), null);
assert.equal(prepareTvWatchedAction({ ...seasonInputs, isWatched: "false" }), null);
assert.equal(prepareTvWatchedAction({ ...seasonInputs, now: "invalid" }), null);
assert.equal(prepareTvWatchedAction({ ...seasonInputs, meta: {
  ...meta, videos: [...meta.videos, meta.videos[0]]
} }), null, "duplicate canonical episode identity is unsafe");

const unknownDate = {
  ...meta, videos: meta.videos.map((v) => v.season === 2 && v.episode === 2
    ? { ...v, released: null } : v)
};
assert.equal(prepareTvWatchedAction({ ...seasonInputs, meta: unknownDate }), null,
  "unverified release date cannot mark full season watched");
const stale = { ...meta, videos: meta.videos.map((v) => v.season === 2 && v.episode === 2
  ? { ...v, released: "2025-02-09T00:00:00Z" } : v) };
assert.equal(confirmTvWatchedAction(season, { ...seasonInputs, meta: stale }, {
  remoteKey: "ENTER", focused: true, fingerprint: season.fingerprint
}), null, "metadata drift after confirmation must fail closed");

const removeInputs = { ...seasonInputs, isWatched: false };
const remove = prepareTvWatchedAction(removeInputs);
assert.deepEqual(remove.action,
  { action: "MetaDetails", args: { action: "MarkSeasonAsWatched", args: [2, false] } });
assert.equal(confirmTvWatchedAction(remove, removeInputs, {
  remoteKey: "ENTER", focused: true, fingerprint: remove.fingerprint
}), null, "removing watched state requires separate acknowledgement");
assert.deepEqual(confirmTvWatchedAction(remove, removeInputs, {
  remoteKey: "ENTER", focused: true, fingerprint: remove.fingerprint,
  unwatchAcknowledged: true
}), remove.action);

const sendOnce = createTvOneShotConfirmation();
const confirmedRemote = {
  remoteKey: "DPAD_CENTER", focused: true, fingerprint: title.fingerprint
};
assert.deepEqual(sendOnce(title, inputs, confirmedRemote), title.action);
assert.equal(sendOnce(title, inputs, confirmedRemote), null,
  "a held remote button must not dispatch a duplicate title watched action");
assert.equal(sendOnce(title, { ...inputs, libraryItemFingerprint: "c".repeat(64) },
  confirmedRemote), null, "changed account records must be reloaded first");

const impossibleDateMeta = {
  ...meta,
  behaviorHints: undefined,
  videos: [{
    id: "tt1234567:1:99", season: 1, episode: 99,
    released: "2025-02-30T00:00:00Z"
  }]
};
const impossibleDateInputs = {
  ...inputs, meta: impossibleDateMeta, expectedMetaId: impossibleDateMeta.id,
  now: "2025-03-03T00:00:00Z"
};
assert.equal(prepareTvWatchedAction(impossibleDateInputs), null,
  "normalised impossible calendar dates must not authorize a title action");
assert.equal(prepareTvWatchedAction({
  ...impossibleDateInputs, scope: "season", season: 1
}), null, "normalised impossible calendar dates must not authorize a season action");
assert.equal(prepareTvWatchedAction({
  ...inputs, now: "2026-02-30T00:00:00Z"
}), null, "an impossible current date must fail closed");
assert.equal(prepareTvWatchedAction({
  ...inputs, meta: { ...meta, id: "" }, expectedMetaId: ""
}), null, "an empty metadata identity must fail closed");
assert.equal(prepareTvWatchedAction({
  ...inputs,
  meta: {
    ...meta,
    behaviorHints: undefined,
    videos: [{ id: "   ", season: 1, episode: 1, released: "2025-01-01T00:00:00Z" }]
  }
}), null, "a whitespace-only canonical video identity must fail closed");

const offsetDateMeta = {
  ...meta,
  behaviorHints: undefined,
  videos: [{
    id: "tt1234567:1:100", season: 1, episode: 100,
    released: "2024-02-29T01:00:00.123456+01:00"
  }]
};
assert.ok(prepareTvWatchedAction({
  ...inputs, meta: offsetDateMeta, expectedMetaId: offsetDateMeta.id,
  scope: "season", season: 1, now: "2024-02-29T00:00:01Z"
}), "valid leap-day RFC3339 timestamps with an offset remain accepted");

assert.deepEqual(meta, before, "preparation and confirmation never mutate metadata");
console.log("PASS: Fire TV bulk watched action payload and fail closed UI contract");
