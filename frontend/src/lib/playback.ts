import type { LocationView } from "@/types/domain";

/**
 * Route playback, shared by the person page's history and the map's playback panel (the app does
 * the same in mobile/src/components/WebMap.tsx). The marker travels along the recorded line at an
 * even pace, measured in metres, instead of hopping from one recorded point to the next.
 */

/** Points this close to the previous kept one are standing-still jitter, not travel. */
const MIN_STEP_M = 15;
/** At 1x a whole route takes about this long, however long it is ... */
const FULL_ROUTE_S = 90;
/** ... but a short walk is not slowed down below this. */
const MIN_PACE_MPS = 25;

export interface Track {
  points: LocationView[];
  /** Metres travelled up to each point. */
  cum: number[];
  /** Direction of travel of each stretch, degrees from north (one fewer than the points). */
  dir: number[];
  total: number;
}

export interface TrackPosition {
  lat: number;
  lng: number;
  course: number;
  /** The last recorded point passed. */
  index: number;
}

function metersBetween(a: LocationView, b: LocationView): number {
  const toR = Math.PI / 180;
  const dLat = (b.latitude - a.latitude) * toR;
  const dLng = (b.longitude - a.longitude) * toR;
  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.latitude * toR) * Math.cos(b.latitude * toR) * Math.sin(dLng / 2) ** 2;
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}

function bearing(a: LocationView, b: LocationView): number {
  const y = b.latitude - a.latitude;
  const x = (b.longitude - a.longitude) * Math.cos((a.latitude * Math.PI) / 180);
  return ((Math.atan2(x, y) * 180) / Math.PI + 360) % 360;
}

/** In time order, real fixes only, without the jitter of a tracker lying still. */
export function buildTrack(history: LocationView[]): Track {
  const sorted = history
    .filter((p) => p.valid)
    .sort((a, b) => new Date(a.ts).getTime() - new Date(b.ts).getTime());
  const points: LocationView[] = [];
  const cum: number[] = [];
  const dir: number[] = [];
  for (const p of sorted) {
    const last = points[points.length - 1];
    if (!last) {
      points.push(p);
      cum.push(0);
      continue;
    }
    const step = metersBetween(last, p);
    if (step < MIN_STEP_M) continue;
    dir.push(bearing(last, p));
    cum.push(cum[cum.length - 1] + step);
    points.push(p);
  }
  return { points, cum, dir, total: cum[cum.length - 1] ?? 0 };
}

/** Where the marker is after `d` metres; null for an empty track. */
export function positionAt(track: Track, d: number): TrackPosition | null {
  const { points, cum, dir } = track;
  if (points.length === 0) return null;
  if (points.length === 1) {
    return { lat: points[0].latitude, lng: points[0].longitude, course: points[0].course, index: 0 };
  }
  const at = Math.min(track.total, Math.max(0, d));
  // Last point at or before `at`.
  let lo = 0;
  let hi = points.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (cum[mid] <= at) lo = mid;
    else hi = mid - 1;
  }
  const i = Math.min(lo, points.length - 2);
  const k = (at - cum[i]) / (cum[i + 1] - cum[i]);
  const a = points[i];
  const b = points[i + 1];
  return {
    lat: a.latitude + (b.latitude - a.latitude) * k,
    lng: a.longitude + (b.longitude - a.longitude) * k,
    course: dir[i],
    index: lo,
  };
}

/** Distance along the track of the point recorded closest in time to `ms`. */
export function distanceAtTime(track: Track, ms: number): number {
  let best = 0;
  let bestGap = Infinity;
  track.points.forEach((p, i) => {
    const gap = Math.abs(new Date(p.ts).getTime() - ms);
    if (gap < bestGap) {
      bestGap = gap;
      best = i;
    }
  });
  return track.cum[best] ?? 0;
}

/** Metres of route per second of playback. */
export function paceOf(track: Track, speed: number): number {
  return Math.max(MIN_PACE_MPS, track.total / FULL_ROUTE_S) * speed;
}
