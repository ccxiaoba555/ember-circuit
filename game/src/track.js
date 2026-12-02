// Ember Circuit — track geometry. A track is a closed Catmull-Rom loop
// sampled into a dense centreline; everything else (cars, AI, laps) works
// in "distance along the track" coordinates, which makes lap counting,
// positions and the racing line cheap and exact.

import { clamp } from './random.js';

/** World distance between two sampled centreline points (dense enough to be even). */
const SAMPLE_STEP = 8;

/**
 * Sample a closed Catmull-Rom spline through `points` into a centreline.
 * Returns { pts, cum, length } where pts[i] = {x, y}, cum[i] is the distance
 * along the track to pts[i], and length is the total lap length.
 */
export function buildCentreline(points) {
  const n = points.length;
  const pts = [];
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    // How many samples this edge needs for roughly even spacing.
    const edgeLen = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const steps = Math.max(4, Math.round(edgeLen / SAMPLE_STEP));
    for (let j = 0; j < steps; j++) {
      const t = j / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1[0] +
          (-p0[0] + p2[0]) * t +
          (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
          (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const y =
        0.5 *
        (2 * p1[1] +
          (-p0[1] + p2[1]) * t +
          (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
          (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      pts.push({ x, y });
    }
  }
  const cum = [0];
  for (let i = 1; i <= pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i % pts.length];
    cum.push(cum[i - 1] + Math.hypot(b.x - a.x, b.y - a.y));
  }
  return { pts, cum, length: cum[pts.length] };
}

export class Track {
  constructor(def) {
    this.def = def;
    this.name = def.name;
    this.id = def.id;
    const { pts, cum, length } = buildCentreline(def.points);
    this.pts = pts;
    this.cum = cum;
    this.length = length;
    this.count = pts.length;
    // Decorative scatter (trees, tyre stacks) placed once per track, kept
    // off the asphalt by construction: at least 130px from the centreline.
    this.decor = [];
  }

  /** Wrap a distance into [0, length). */
  wrap(s) {
    let v = s % this.length;
    if (v < 0) v += this.length;
    return v;
  }

  /** Centreline point + heading at distance `s` along the track. */
  pointAt(s) {
    const w = this.wrap(s);
    // Binary search the cumulative table.
    let lo = 0;
    let hi = this.count;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.cum[mid] <= w) lo = mid + 1;
      else hi = mid;
    }
    const i = Math.max(0, lo - 1);
    const a = this.pts[i];
    const b = this.pts[(i + 1) % this.count];
    const segLen = this.cum[i + 1] - this.cum[i] || 1;
    const t = clamp((w - this.cum[i]) / segLen, 0, 1);
    const x = a.x + (b.x - a.x) * t;
    const y = a.y + (b.y - a.y) * t;
    const heading = Math.atan2(b.y - a.y, b.x - a.x);
    return { x, y, heading };
  }

  /**
   * Nearest centreline point to (x, y). `hint` is the caller's last index:
   * cars move a little per step, so a local window is exact and fast.
   * Returns { s, dist, index, side } where side is signed lateral offset
   * (positive = left of the direction of travel).
   */
  nearest(x, y, hint = 0) {
    const n = this.count;
    const win = 48;
    let best = -1;
    let bestD2 = Infinity;
    const scan = (i) => {
      const p = this.pts[((i % n) + n) % n];
      const dx = p.x - x;
      const dy = p.y - y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = ((i % n) + n) % n;
      }
    };
    for (let k = -win; k <= win; k++) scan(hint + k);
    // If the hint was stale (teleport, first frame), fall back to a full scan.
    if (bestD2 > 220 * 220) {
      for (let i = 0; i < n; i++) scan(i);
    }
    const p = this.pts[best];
    const q = this.pts[(best + 1) % n];
    const dx = q.x - p.x;
    const dy = q.y - p.y;
    const segLen2 = dx * dx + dy * dy || 1;
    let t = ((x - p.x) * dx + (y - p.y) * dy) / segLen2;
    t = clamp(t, 0, 1);
    const nx = p.x + dx * t;
    const ny = p.y + dy * t;
    const s = this.cum[best] + Math.sqrt(segLen2) * t;
    const heading = Math.atan2(dy, dx);
    // Signed lateral offset: cross product of heading with (point - centre).
    const side = (x - nx) * -Math.sin(heading) + (y - ny) * Math.cos(heading);
    return { s: this.wrap(s), dist: Math.hypot(x - nx, y - ny), index: best, side };
  }

  /** Absolute curvature (radians per pixel) a little ahead of `s`. */
  curvatureAt(s, ahead = 60) {
    const a = this.pointAt(s + ahead - 24).heading;
    const b = this.pointAt(s + ahead + 24).heading;
    let d = b - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return Math.abs(d) / 48;
  }

  /** Heading change over the next `look` pixels: +1 means the road bends left. */
  bendAhead(s, look = 160) {
    const a = this.pointAt(s).heading;
    const b = this.pointAt(s + look).heading;
    let d = b - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return d;
  }

  /** Bounding box of the centreline, for the camera and minimap. */
  bounds() {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of this.pts) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    return { minX, minY, maxX, maxY };
  }
}
