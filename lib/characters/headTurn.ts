// Fake 3D head turn for a flat logo, the same idea as the blob's eyes:
// the eyes are treated as painted on a sphere (the round part of the head),
// so turning the head slides them across the face, squashes them toward the
// rim, tilts them near the poles and hides them past the edge. Anything that
// sticks out past the sphere (the tail logo's tail) sits a little behind
// the head, so it swings the opposite way.
//
// Coordinates: x right, y down (screen), z toward the viewer.
// yaw > 0 turns the face to the right, pitch > 0 tilts it up.

/** Absolute M/L/C/Z path, flattened so its points can be moved every frame. */
export type PathPoints = { cmds: string[]; counts: number[]; pts: Float64Array };

export function parsePath(d: string): PathPoints {
  const toks = d.match(/[MLCZ]|-?\d*\.?\d+(?:e-?\d+)?/g) ?? [];
  const cmds: string[] = [], counts: number[] = [], nums: number[] = [];
  let cmd = '';
  for (let i = 0; i < toks.length;) {
    if (/^[MLCZ]$/.test(toks[i])) {
      cmd = toks[i++];
      if (cmd === 'Z') { cmds.push('Z'); counts.push(0); continue; }
    }
    // numbers after a command repeat it (after M they mean L)
    const n = cmd === 'C' ? 6 : 2;
    for (let k = 0; k < n; k++) nums.push(Number(toks[i++]));
    cmds.push(cmd);
    counts.push(n / 2);
    if (cmd === 'M') cmd = 'L';
  }
  return { cmds, counts, pts: Float64Array.from(nums) };
}

export function toPath(p: PathPoints, out: Float64Array): string {
  let s = '', j = 0;
  for (let i = 0; i < p.cmds.length; i++) {
    s += p.cmds[i];
    for (let k = 0; k < p.counts[i]; k++, j += 2) {
      s += `${k ? ' ' : ''}${out[j].toFixed(1)} ${out[j + 1].toFixed(1)}`;
    }
  }
  return s;
}

export type Turn = { cq: number; sq: number; cp: number; sp: number };
export const turn = (yaw: number, pitch: number): Turn =>
  ({ cq: Math.cos(yaw), sq: Math.sin(yaw), cp: Math.cos(pitch), sp: Math.sin(pitch) });

/** Rotate (x, y, z) by the head turn: pitch first, then yaw. Writes into `o`. */
function rotate(t: Turn, x: number, y: number, z: number, o: number[]) {
  const y1 = y * t.cp - z * t.sp;
  const z1 = y * t.sp + z * t.cp;
  o[0] = x * t.cq + z1 * t.sq;
  o[1] = y1;
  o[2] = -x * t.sq + z1 * t.cq;
}

const tmp = [0, 0, 0];

/**
 * A point on the front of the unit sphere, seen at (x, y) when facing
 * forward, re-projected after the turn. Points that turn past the rim stick
 * to it. Returns the new (x, y) in `o` and the depth (z) as the result.
 */
export function onSphere(t: Turn, x: number, y: number, o: number[]): number {
  let r2 = x * x + y * y;
  if (r2 > 0.99) { const k = Math.sqrt(0.99 / r2); x *= k; y *= k; r2 = 0.99; }
  rotate(t, x, y, Math.sqrt(1 - r2), tmp);
  let [nx, ny] = tmp;
  if (tmp[2] < 0) { const k = 1 / (Math.hypot(nx, ny) || 1); nx *= k; ny *= k; }
  o[0] = nx; o[1] = ny;
  return tmp[2];
}

const smooth = (a: number, b: number, v: number) => {
  const u = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return u * u * (3 - 2 * u);
};

/** How much of a body point belongs to the part behind the head (0 = on the head's rim/inside it). */
export const behindWeight = (x: number, y: number) => smooth(1.06, 1.5, Math.hypot(x, y));

/**
 * Body outline point. The head's silhouette is a circle, which looks the same
 * from every angle, so points on it stay put; points out past it (weight w)
 * sit `depth` behind the head and rotate with it.
 */
export function behindHead(t: Turn, x: number, y: number, w: number, depth: number, o: number[]) {
  rotate(t, x, y, -depth * w, tmp);
  o[0] = x + (tmp[0] - x) * w;
  o[1] = y + (tmp[1] - y) * w;
}
