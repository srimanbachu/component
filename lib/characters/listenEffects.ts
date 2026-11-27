// What each logo character shows while it listens, its counterpart to the
// blob's rainbow orbits (same colours, so the three feel like one family):
//
//  corona:  the round logo is a black disc, so it gets an eclipse corona: a
//           ring of rainbow bars around the rim that dances like an audio
//           visualiser with your voice and slowly rotates its colours.
//  ripples: the tail logo "hears" you: rainbow sonar arcs ripple out from
//           its face in the direction it's looking, faster and stronger as
//           you talk. (Its tail also wags; that lives in LogoAnimator.)

const SVG_NS = 'http://www.w3.org/2000/svg';

// the blob's orbit colours, ordered into a loop around the colour wheel
const PALETTE = ['#8f7cf2', '#c56fd6', '#e0708c', '#c9a65a', '#d8c457', '#9cd56a', '#79d3a6', '#5cb6e8', '#6e8ef2'];
const RGB = PALETTE.map(h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)));

/** Colour at position u (any real number) around the palette loop. */
function paletteAt(u: number) {
  const n = RGB.length;
  const p = ((u % 1) + 1) % 1 * n;
  const i = Math.floor(p), k = p - i;
  const a = RGB[i], b = RGB[(i + 1) % n];
  return `rgb(${a.map((v, j) => Math.round(v + (b[j] - v) * k)).join(',')})`;
}

export type ListenStyle = 'corona' | 'ripples';

export type ListenFrame = {
  time: number; dt: number;
  listen: number;           // 0..1, eased in/out by the animator
  level: number;            // smoothed voice level 0..1
  onset: boolean;           // a burst of speech just started
  cx: number; cy: number;   // head centre (viewBox units, after hops)
  unit: number;             // head radius (after the goodbye shrink)
  yaw: number; pitch: number;
};

export interface ListenEffect { update(f: ListenFrame): void }

function el<K extends keyof SVGElementTagNameMap>(name: K, attrs: Record<string, string | number>, parent: Element) {
  const node = document.createElementNS(SVG_NS, name);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  parent.appendChild(node);
  return node;
}
const f1 = (v: number) => v.toFixed(1);

/* ---------- corona: rainbow equaliser ring around the disc ---------- */
const BARS = 56;

class Corona implements ListenEffect {
  private group: SVGGElement;
  private bars: SVGLineElement[];
  private len = new Float64Array(BARS);
  private vel = new Float64Array(BARS);
  private phase = Float64Array.from({ length: BARS }, (_, i) => (i * 2.399) % (Math.PI * 2));   // golden-angle scatter

  constructor(layer: SVGGElement) {
    this.group = el('g', { 'stroke-linecap': 'round' }, layer);
    this.bars = Array.from({ length: BARS }, () => el('line', {}, this.group));
  }

  update(f: ListenFrame) {
    const visible = f.listen > 0.01 || this.len.some(l => l > 0.002);
    this.group.setAttribute('display', visible ? 'inline' : 'none');
    if (!visible) return;

    const w = (Math.PI * 2 * 1.12 / BARS) * 0.52 * f.unit;   // bar thickness: about half the slot
    this.group.setAttribute('stroke-width', f1(w));
    const spin = f.time * 0.12;
    for (let i = 0; i < BARS; i++) {
      // each bar listens to its own mix of slow waves, so the ring ripples instead of pulsing as one
      const p = this.phase[i];
      const wave = 0.5 + 0.5 * Math.sin(f.time * 7.3 + p) * Math.sin(f.time * 3.1 + p * 1.7);
      const goal = f.listen * (0.05 + f.level * (0.12 + 0.42 * wave));
      // fast, slightly bouncy springs (sub-stepped, frames can be up to 33 ms)
      const steps = Math.max(1, Math.ceil(f.dt / (1 / 240))), h = f.dt / steps;
      for (let s = 0; s < steps; s++) {
        this.vel[i] += (520 * (goal - this.len[i]) - 26 * this.vel[i]) * h;
        this.len[i] += this.vel[i] * h;
      }
      const len = Math.max(0, this.len[i]);
      const a = (i / BARS) * Math.PI * 2 + spin;
      const ca = Math.cos(a), sa = Math.sin(a);
      const r0 = 1.12 * f.unit, r1 = r0 + len * f.unit;
      const bar = this.bars[i];
      bar.setAttribute('x1', f1(f.cx + ca * r0));
      bar.setAttribute('y1', f1(f.cy + sa * r0));
      bar.setAttribute('x2', f1(f.cx + ca * r1));
      bar.setAttribute('y2', f1(f.cy + sa * r1));
      bar.setAttribute('stroke', paletteAt(i / BARS + f.time * 0.06));
      bar.setAttribute('opacity', Math.min(1, len / 0.03).toFixed(2));
    }
  }
}

/* ---------- ripples: rainbow sonar arcs out of the face ---------- */
const POOL = 7;
const LIFE = 1.3;    // seconds a ripple lives

class Ripples implements ListenEffect {
  private arcs: SVGPathElement[];
  private live: { born: number; strength: number; hue: number }[] = [];
  private nextAt = 0;
  private hue = 0;

  constructor(layer: SVGGElement) {
    const g = el('g', { fill: 'none', 'stroke-linecap': 'round' }, layer);
    this.arcs = Array.from({ length: POOL }, () => el('path', {}, g));
  }

  private spawn(t: number, strength: number) {
    this.live.push({ born: t, strength, hue: this.hue });
    this.hue += 0.13;
    if (this.live.length > POOL) this.live.shift();
  }

  update(f: ListenFrame) {
    const t = f.time;
    // steady pulse while listening, quicker with a louder voice, plus one on each onset
    if (f.listen > 0.5) {
      if (f.onset) { this.spawn(t, 1); this.nextAt = t + 0.18; }
      else if (t >= this.nextAt) {
        this.spawn(t, 0.45 + f.level * 0.55);
        this.nextAt = t + 0.62 - f.level * 0.4;
      }
    }
    this.live = this.live.filter(r => t - r.born < LIFE);

    // arcs open toward where the face points (right, steered by the head turn)
    const dir = f.yaw * 0.9 - f.pitch * 0.9;
    this.arcs.forEach((arc, i) => {
      const r = this.live[i];
      if (!r) { arc.setAttribute('d', ''); return; }
      const u = (t - r.born) / LIFE;
      const ease = 1 - (1 - u) ** 2.2;
      const radius = (1.18 + 1.05 * ease) * f.unit;
      const half = 0.5 + 0.22 * ease;     // opens up as it travels
      const a0 = dir - half, a1 = dir + half;
      arc.setAttribute('d',
        `M${f1(f.cx + Math.cos(a0) * radius)} ${f1(f.cy + Math.sin(a0) * radius)}` +
        `A${f1(radius)} ${f1(radius)} 0 0 1 ${f1(f.cx + Math.cos(a1) * radius)} ${f1(f.cy + Math.sin(a1) * radius)}`);
      arc.setAttribute('stroke', paletteAt(r.hue));
      arc.setAttribute('stroke-width', f1(f.unit * (0.14 - 0.07 * ease) * (0.65 + 0.35 * r.strength)));
      arc.setAttribute('opacity', ((1 - u) ** 1.1 * Math.min(1, 0.5 + r.strength) * Math.min(1, f.listen * 1.5)).toFixed(2));
    });
  }
}

export function createListenEffect(style: ListenStyle, layer: SVGGElement): ListenEffect {
  return style === 'corona' ? new Corona(layer) : new Ripples(layer);
}
