import stableStoryOrderVideos from "./src-android-contract-reference.mjs";

// Pure Android TV / Fire TV client integration reference. Does not contact Stremio.
function validMeta(meta, expectedMetaId) {
  if (!meta || meta.type !== "series" || typeof meta.id !== "string"
      || meta.id.trim().length === 0 || meta.id !== expectedMetaId
      || !Array.isArray(meta.videos) || meta.videos.length === 0) {
    return false;
  }
  const ids = meta.videos.map((video) => video?.id);
  return ids.every((id) => typeof id === "string" && id.trim().length > 0)
      && new Set(ids).size === ids.length
      && meta.videos.every((video) => Number.isInteger(video.season) && video.season >= 0);
}

function parseRfc3339(value) {
  if (typeof value !== "string") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(\.\d+)?(Z|([+-])(\d{2}):(\d{2}))$/.exec(value);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  const millisecond = Number((match[7] || ".0").slice(1, 4).padEnd(3, "0"));
  const local = new Date(0);
  local.setUTCFullYear(year, month - 1, day);
  local.setUTCHours(hour, minute, second, millisecond);
  if (local.getUTCFullYear() !== year || local.getUTCMonth() !== month - 1
      || local.getUTCDate() !== day || local.getUTCHours() !== hour
      || local.getUTCMinutes() !== minute || local.getUTCSeconds() !== second) {
    return null;
  }

  let offset = 0;
  if (match[8] !== "Z") {
    const offsetHour = Number(match[10]);
    const offsetMinute = Number(match[11]);
    if (offsetHour > 23 || offsetMinute > 59) return null;
    offset = (offsetHour * 60 + offsetMinute) * 60_000;
    if (match[9] === "-") offset *= -1;
  }
  return local.getTime() - offset;
}

function released(video, when) {
  const instant = parseRfc3339(video.released);
  return instant !== null && instant <= when;
}

function storyMembers(meta) {
  const story = stableStoryOrderVideos(meta.videos, meta.behaviorHints);
  return story || meta.videos.filter((video) => video.season > 0);
}

// Prepare a remote-friendly, explicit confirmation rather than immediately mutating an account.
export function prepareTvWatchedAction({
  meta, expectedMetaId, metaReady, libraryReady, accountFingerprint, libraryItemFingerprint,
  scope, season, isWatched, now
}) {
  if (metaReady !== true || libraryReady !== true
      || typeof isWatched !== "boolean" || !validMeta(meta, expectedMetaId)
      || !/^[a-f0-9]{64}$/.test(accountFingerprint || "")
      || !/^[a-f0-9]{64}$/.test(libraryItemFingerprint || "")) {
    return null;
  }
  const when = parseRfc3339(now);
  if (when === null) return null;

  let videos, payload;
  if (scope === "series" && season == null) {
    videos = storyMembers(meta).filter((video) => released(video, when));
    payload = { action: "MetaDetails", args: { action: "MarkAsWatched", args: isWatched } };
  } else if (scope === "season" && Number.isInteger(season) && season > 0) {
    videos = meta.videos.filter((video) => video.season === season);
    // The existing Core MarkSeasonAsWatched acts on every listed season video.
    // Both watched and unwatched affect ALL listed season episodes in current Core.
    // Refuse either action unless every entry is confirmed released, otherwise
    // future or TBC watched state could be rewritten unexpectedly.
    if (!videos.every((video) => released(video, when))) return null;
    payload = {
      action: "MetaDetails",
      args: { action: "MarkSeasonAsWatched", args: [season, isWatched] }
    };
  } else {
    return null;
  }

  if (videos.length === 0) return null;
  const selectedIds = videos.map((video) => video.id).sort();
  const allMetadata = meta.videos.map((video) => [
    video.id, video.season, video.episode ?? null, video.released ?? null
  ]).sort((a, b) => a[0].localeCompare(b[0]));
  const fingerprint = JSON.stringify([
    accountFingerprint, libraryItemFingerprint,
    meta.id, scope, season ?? null, isWatched, selectedIds, allMetadata
  ]);
  const label = (isWatched ? "Mark " : "Remove watched status from ")
    + videos.length + " episodes "
    + (scope === "season" ? "in season " + season : "in this series");

  return {
    fingerprint,
    confirmationLabel: label,
    selectedIds,
    requiresUnwatchAcknowledgement: !isWatched,
    action: payload
  };
}

// Only an explicit, focused remote activation after a fresh metadata recheck can dispatch.
// Arrow navigation, stale details, aborted confirmation and removed-watched without a
// separate acknowledgement must have zero effects.
export function confirmTvWatchedAction(prepared, liveInputs, confirmation) {
  if (!prepared || !confirmation || confirmation.focused !== true
      || !["DPAD_CENTER", "ENTER"].includes(confirmation.remoteKey)
      || confirmation.fingerprint !== prepared.fingerprint) {
    return null;
  }
  const fresh = prepareTvWatchedAction(liveInputs);
  if (!fresh || fresh.fingerprint !== prepared.fingerprint) return null;
  if (fresh.requiresUnwatchAcknowledgement
      && confirmation.unwatchAcknowledged !== true) return null;
  return fresh.action;
}


// Local one-use dispatch gate. After a command is issued, wait for a fresh Core
// account readback before offering another attempt. This is not server-side
// compare-and-swap and cannot resolve simultaneous mutations by other clients.
export function createTvOneShotConfirmation() {
  const consumed = new Set();
  return (prepared, liveInputs, confirmation) => {
    const payload = confirmTvWatchedAction(prepared, liveInputs, confirmation);
    if (!payload || consumed.has(prepared.fingerprint)) return null;
    consumed.add(prepared.fingerprint);
    return payload;
  };
}
