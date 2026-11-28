// Animates a fixed logo shape as a character. The outline doesn't morph
// (unlike the blob); the whole body hops, squashes, leans and spins on
// springs, and the head turns toward the cursor in fake 3D (see headTurn.ts):
// the eyes slide around a sphere and anything behind the head swings the
// other way. It responds to the same controls as the blob (listening, voice
// level, press, reactions to what you said).
import type { Reaction } from '../blob/InteractiveBlob';
import type { LogoSpec } from './logos';
import { behindHead, behindWeight, onSphere, parsePath, toPath, turn, type PathPoints } from './headTurn';
import { createListenEffect, type ListenEffect } from './listenEffects';

const SVG_NS = 'http://www.w3.org/2000/svg';
const INK = '#0a0a0a';

type State = {
  x: number; y: number;      // body offset, in body radii
  sx: number; sy: number;    // squash / stretch
  rot: number;               // deg
  scale: number;             // overall size (goodbye shrinks to nothing)
  squint: number;            // 0 open .. 1 shut
  eyeScale: number;          // eyes a touch bigger while hovered / listening
  gazeX: number; gazeY: number;   // head turn, -1..1 of the max: + right / + up
  listen: number;            // 0..1 listening effect, eased in and out
};
type Key = keyof State;
const KEYS: Key[] = ['x', 'y', 'sx', 'sy', 'rot', 'scale', 'squint', 'eyeScale', 'gazeX', 'gazeY', 'listen'];
const REST: State = { x: 0, y: 0, sx: 1, sy: 1, rot: 0, scale: 1, squint: 0, eyeScale: 1, gazeX: 0, gazeY: 0, listen: 0 };

// [stiffness, damping]
const SPRING: Partial<Record<Key, [number, number]>> = {
  squint: [420, 32], eyeScale: [420, 32],
  gazeX: [140, 20], gazeY: [140, 20],
  rot: [130, 13],
  listen: [90, 19],          // critically damped: grows in and fades out without a bounce
};
const DEFAULT_SPRING: [number, number] = [170, 15];
const MAX_SUBSTEP = 1 / 240;

// What it does when it understands a phrase: [target, ms].
// `follow: 0` stops the cursor from steering the gaze for that step.
type Target = Partial<State> & { follow?: number };
type Step = [Target, number];
const NOD: Step[] = [[{ y: 0.06, sy: 0.93, sx: 1.04 }, 170], [{}, 250]];
const REACTIONS: Record<Reaction, Step[]> = {
  heard: NOD,
  story: NOD,
  // a hop with a happy squint, then a little head tilt
  greeting: [
    [{ y: -0.32, sy: 1.08, sx: 0.94, squint: 0.55, follow: 0 }, 240],
    [{ sy: 0.93, sx: 1.05, squint: 0.55, follow: 0 }, 170],
    [{ rot: -6, squint: 0.55, follow: 0 }, 700],
  ],
  // tilts its head and looks up, thinking
  question: [[{ rot: -12, gazeX: 0.5, gazeY: 0.7, follow: 0 }, 1500]],
  // two bouncy hops
  excited: [
    [{ y: -0.36, sy: 1.1, sx: 0.93, squint: 0.5, follow: 0 }, 200],
    [{ sy: 0.9, sx: 1.08, squint: 0.5, follow: 0 }, 140],
    [{ y: -0.28, sy: 1.08, sx: 0.94, squint: 0.5, follow: 0 }, 190],
    [{ sy: 0.92, sx: 1.06, squint: 0.5, follow: 0 }, 150],
    [{ squint: 0.4, follow: 0 }, 300],
  ],
  // a slow, warm bow
  thanks: [[{ y: 0.04, rot: 8, sy: 0.95, squint: 0.65, follow: 0 }, 1400]],
  // slumps, eyes low and heavy
  sad: [[{ y: 0.06, sy: 0.9, sx: 1.05, rot: 4, squint: 0.45, gazeX: 0, gazeY: -0.8, follow: 0 }, 1900]],
  // wobbles and glances side to side
  confused: [
    [{ rot: -10, gazeX: -0.7, follow: 0 }, 320],
    [{ rot: 9, gazeX: 0.7, follow: 0 }, 320],
    [{ rot: -5, gazeX: -0.3, squint: 0.3, follow: 0 }, 320],
    [{ squint: 0.3, follow: 0 }, 300],
  ],
  // rocks a wave, shrinks away, then pops back
  goodbye: [
    [{ rot: 9, squint: 0.5, follow: 0 }, 220],
    [{ rot: -9, squint: 0.5, follow: 0 }, 220],
    [{ rot: 9, squint: 0.5, follow: 0 }, 220],
    [{ scale: 0.06, follow: 0 }, 700],
    [{}, 250],
  ],
  // winds up and does a full spin (rotation is wrapped back to 0 afterwards)
  create: [
    [{ sy: 0.86, sx: 1.08, follow: 0 }, 220],
    [{ rot: 360, y: -0.2, follow: 0 }, 700],
    [{ rot: 360, follow: 0 }, 300],
  ],
};

const IDLE_AFTER_MS = 700;
const BLINK_GAP: [number, number] = [2200, 5400];
const BLINK_GAP_IDLE: [number, number] = [1600, 3800];
const DRIFT = 0.043;     // max travel toward the cursor, as a fraction of the viewBox
const MAX_TILT = 8;      // deg of lean at fast cursor speed
const MAX_YAW = 0.42;    // rad the head turns at full gaze (less than the blob: these eyes already reach the rim)
const MAX_PITCH = 0.34;
const BEHIND_DEPTH = 0.32;
const WAG_SPEED = 9;        // rad/s of the tail wag while listening  // how far behind the head the tail sits, in head radii

const clamp1 = (v: number) => Math.max(-1, Math.min(1, v));
const randomGap = ([a, b]: [number, number]) => a + Math.random() * (b - a);
const f = (v: number) => v.toFixed(2);

let clipIds = 0;

export class LogoAnimator {
  private svg: SVGSVGElement;
  private spec: LogoSpec;
  private cur: State = { ...REST };
  private vel: State = Object.fromEntries(KEYS.map(k => [k, 0])) as State;

  private root!: SVGGElement;
  private body!: SVGGElement;
  private bodyPath!: SVGPathElement;
  private clipPath!: SVGPathElement;
  private eyes: { el: SVGPathElement; pts: PathPoints; out: Float64Array; cx: number; cy: number }[] = [];
  // body outline, plus how much of each point is behind the head (all 0 for the round logo)
  private outline!: PathPoints;
  private outlineOut!: Float64Array;
  private behind!: Float64Array;
  private hasBehind = false;
  private lastTurnKey = '';
  private effect!: ListenEffect;
  private onset = false;
  private dt = 0;

  private time = 0;
  private last = 0;
  private raf = 0;
  private reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  // cursor
  private hasCursor = false;
  private hovering = false;
  private lastMoveAt = -Infinity;
  private lastPointer: { x: number; y: number; t: number } | null = null;
  private cursorVel = { x: 0, y: 0 };
  private cursorGaze = { x: 0, y: 0 };
  private driftTarget = { x: 0, y: 0 };
  private drift = { x: 0, y: 0, vx: 0, vy: 0 };
  private tilt = 0;

  // blink
  private nextBlinkAt = 0;
  private blinkUntil = 0;
  private blink = 0;

  // activity
  private listening = false;
  private level = 0;
  private prevLevel = 0;
  private reaction: { steps: Step[]; start: number } | null = null;
  private pressed: 'no' | 'soft' | 'deep' = 'no';
  private reboundUntil = 0;

  constructor(svg: SVGSVGElement, spec: LogoSpec) {
    this.svg = svg;
    this.spec = spec;
    this.build();
  }

  /* ---------- public controls (same as InteractiveBlob) ---------- */
  setListening(v: boolean) { this.listening = v; }
  setLevel(v: number) { this.level = v; }
  react(kind: Reaction) { this.reaction = { steps: REACTIONS[kind], start: performance.now() }; }
  press(deep = false) { this.pressed = deep ? 'deep' : 'soft'; }
  release() {
    if (this.pressed === 'no') return;
    this.pressed = 'no';
    this.reboundUntil = performance.now() + 170;
  }

  start() {
    window.addEventListener('pointermove', this.onPointerMove, { passive: true });
    document.documentElement.addEventListener('mouseleave', this.recentre);
    window.addEventListener('blur', this.recentre);
    this.nextBlinkAt = performance.now() + this.blinkGap();
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.tick);
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    window.removeEventListener('pointermove', this.onPointerMove);
    document.documentElement.removeEventListener('mouseleave', this.recentre);
    window.removeEventListener('blur', this.recentre);
    this.svg.replaceChildren();
  }

  /* ---------- SVG ---------- */
  private build() {
    const { svg, spec } = this;
    const el = <K extends keyof SVGElementTagNameMap>(name: K, attrs: Record<string, string | number>, parent: Element) => {
      const node = document.createElementNS(SVG_NS, name);
      for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
      parent.appendChild(node);
      return node;
    };
    svg.replaceChildren();
    const [vx, vy, size] = spec.view;
    svg.setAttribute('viewBox', `${vx} ${vy} ${size} ${size}`);

    // the eyes are clipped to the body so looking around never pokes them past the edge
    const clipId = `logo-clip-${++clipIds}`;
    const clip = el('clipPath', { id: clipId }, el('defs', {}, svg));
    this.clipPath = el('path', { d: spec.body }, clip);

    this.root = el('g', {}, svg);
    // listening effect sits behind the character and follows its hops, but doesn't squash with it
    this.effect = createListenEffect(spec.listen, el('g', {}, this.root));
    this.body = el('g', {}, this.root);
    this.bodyPath = el('path', { d: spec.body, fill: INK }, this.body);
    const eyeLayer = el('g', { 'clip-path': `url(#${clipId})` }, this.body);
    this.eyes = spec.eyes.map(e => {
      const pts = parsePath(e.d);
      return { el: el('path', { d: e.d, fill: '#fff' }, eyeLayer), pts, out: new Float64Array(pts.pts.length), cx: e.cx, cy: e.cy };
    });

    const [cx, cy] = spec.center;
    this.outline = parsePath(spec.body);
    this.outlineOut = new Float64Array(this.outline.pts.length);
    this.behind = new Float64Array(this.outline.pts.length / 2);
    for (let i = 0; i < this.behind.length; i++) {
      this.behind[i] = behindWeight((this.outline.pts[i * 2] - cx) / spec.unit, (this.outline.pts[i * 2 + 1] - cy) / spec.unit);
      if (this.behind[i] > 0) this.hasBehind = true;
    }
  }

  /* ---------- helpers ---------- */
  private motion() { return this.reduceMotion.matches ? 0.3 : 1; }
  private cursorIdle() { return performance.now() - this.lastMoveAt > IDLE_AFTER_MS; }
  private blinkGap() { return randomGap(this.cursorIdle() ? BLINK_GAP_IDLE : BLINK_GAP); }

  /* ---------- cursor ---------- */
  private onPointerMove = (e: PointerEvent) => {
    const now = performance.now();
    const { clientX: x, clientY: y } = e;
    if (this.lastPointer) {
      const dt = Math.max(0.008, (now - this.lastPointer.t) / 1000);
      this.cursorVel.x += ((x - this.lastPointer.x) / dt - this.cursorVel.x) * 0.35;
      this.cursorVel.y += ((y - this.lastPointer.y) / dt - this.cursorVel.y) * 0.35;
    }
    this.lastPointer = { x, y, t: now };
    this.lastMoveAt = now;
    this.hasCursor = true;

    const { view, center, unit } = this.spec;
    const r = this.svg.getBoundingClientRect();
    const px = r.width / view[2];                    // screen px per viewBox unit
    const cx = r.left + (center[0] - view[0] + this.cur.x * unit) * px;
    const cy = r.top + (center[1] - view[1] + this.cur.y * unit) * px;
    const dx = x - cx, dy = y - cy;
    const reach = r.width * 0.45;
    this.cursorGaze = { x: clamp1(dx / reach), y: clamp1(-dy / reach) };
    const travel = DRIFT * view[2] * this.motion();
    this.driftTarget = { x: clamp1(dx / (reach * 3)) * travel, y: clamp1(dy / (reach * 3)) * travel };
    this.hovering = Math.hypot(dx, dy) < unit * px * 1.1 * Math.max(this.cur.scale, 0.3);
  };

  private recentre = () => {
    this.hasCursor = false;
    this.driftTarget = { x: 0, y: 0 };
    this.lastPointer = null;
    this.hovering = false;
  };

  /* ---------- pose ---------- */
  private targetPose(): { pose: State; follow: number } {
    const now = performance.now();
    if (this.reaction) {
      let acc = 0;
      for (const [extra, ms] of this.reaction.steps) {
        acc += ms;
        if (now - this.reaction.start < acc) {
          const { follow = 1, ...pose } = extra;
          return { pose: { ...REST, ...pose }, follow };
        }
      }
      this.reaction = null;
      // a spin ends at 360: call that 0 so it doesn't unwind backwards
      this.cur.rot -= 360 * Math.round(this.cur.rot / 360);
    }
    if (this.listening) return { pose: { ...REST, eyeScale: 1.06 }, follow: 1 };
    if (this.hovering) return { pose: { ...REST, eyeScale: 1.1 }, follow: 1 };
    return { pose: { ...REST }, follow: 1 };
  }

  private adjust(t: State, follow: number, dt: number) {
    const now = performance.now();
    const m = this.motion();

    // gentle breathing so it never looks frozen
    t.sy *= 1 + 0.012 * Math.sin(this.time * 2.2) * m;

    // voice: stretch up with the level, hop on speech onsets
    this.onset = false;
    if (this.listening) {
      t.listen = 1;
      t.sy += this.level * 0.12;
      t.sx -= this.level * 0.05;
      t.eyeScale += this.level * 0.08;
      if (this.level - this.prevLevel > 0.12) {
        this.vel.y -= (1.2 + this.level * 1.5) * m;
        this.onset = true;
      }
    }
    this.prevLevel = this.level;

    // press squeeze (eyes squeeze shut), then a quick rebound stretch
    if (this.pressed !== 'no') {
      const k = this.pressed === 'deep' ? 1.6 : 1;
      t.sx *= 1 + 0.12 * k;
      t.sy *= 1 - 0.14 * k;
      t.squint = Math.max(t.squint, 0.85);
    } else if (now < this.reboundUntil) {
      t.sx *= 0.95;
      t.sy *= 1.07;
      t.y -= 0.05;
    }

    // blinking
    if (now >= this.nextBlinkAt) {
      this.blinkUntil = now + 120;
      this.nextBlinkAt = Math.random() < 0.2 ? now + 260 : now + this.blinkGap();   // sometimes a double blink
    } else if (this.cursorIdle() && this.nextBlinkAt - now > BLINK_GAP_IDLE[1]) {
      this.nextBlinkAt = now + this.blinkGap();     // cursor came to rest: blink sooner
    }
    this.blink += ((now < this.blinkUntil ? 1 : 0) - this.blink) * Math.min(1, dt * 40);

    // cursor velocity fades when no events arrive
    const decay = Math.exp(-dt * 9);
    this.cursorVel.x *= decay;
    this.cursorVel.y *= decay;

    // drift spring + lean
    const d = this.drift;
    d.vx += (160 * (this.driftTarget.x - d.x) - 20 * d.vx) * dt;
    d.vy += (160 * (this.driftTarget.y - d.y) - 20 * d.vy) * dt;
    d.x += d.vx * dt;
    d.y += d.vy * dt;
    const tiltGoal = clamp1(this.cursorVel.x / 1400) * MAX_TILT * m;
    this.tilt += (tiltGoal - this.tilt) * Math.min(1, dt * 10);

    // gaze: blend the pose's gaze with the cursor
    if (this.hasCursor && follow > 0) {
      t.gazeX += (this.cursorGaze.x - t.gazeX) * follow;
      t.gazeY += (this.cursorGaze.y - t.gazeY) * follow;
    }

    // squash & stretch along fast cursor movement
    const vx = Math.min(1, Math.abs(this.cursorVel.x) / 1800);
    const vy = Math.min(1, Math.abs(this.cursorVel.y) / 1800);
    t.sx *= 1 + (vx - vy) * 0.06 * m;
    t.sy *= 1 + (vy - vx) * 0.06 * m;
    return t;
  }

  /* ---------- frame loop ---------- */
  private tick = (now: number) => {
    const dt = Math.min(0.033, (now - this.last) / 1000);
    this.last = now;
    this.time += dt;
    this.dt = dt;
    const { pose, follow } = this.targetPose();
    this.step(this.adjust(pose, follow, dt), dt);
    this.draw();
    this.raf = requestAnimationFrame(this.tick);
  };

  private step(target: State, dt: number) {
    // small fixed sub-steps so stiff springs can't diverge on a slow frame
    const steps = Math.max(1, Math.ceil(dt / MAX_SUBSTEP));
    const h = dt / steps;
    for (let s = 0; s < steps; s++) {
      for (const k of KEYS) {
        const [stiff, damp] = SPRING[k] ?? DEFAULT_SPRING;
        this.vel[k] += (stiff * (target[k] - this.cur[k]) - damp * this.vel[k]) * h;
        this.cur[k] += this.vel[k] * h;
      }
    }
    for (const k of KEYS) {
      if (!Number.isFinite(this.cur[k]) || Math.abs(this.cur[k]) > 1e4) { this.cur[k] = target[k]; this.vel[k] = 0; }
    }
  }

  private draw() {
    const c = this.cur;
    const { center: [cx, cy], base: [px, py], unit } = this.spec;

    this.root.setAttribute('transform', `translate(${f(this.drift.x)} ${f(this.drift.y)}) rotate(${f(this.tilt)} ${cx} ${cy})`);
    // move, spin around the middle, then squash from the bottom so it stays grounded
    const s = Math.max(0, c.scale);
    this.body.setAttribute('transform',
      `translate(${f(c.x * unit)} ${f(c.y * unit)}) rotate(${f(c.rot)} ${cx} ${cy}) ` +
      `translate(${px} ${py}) scale(${f(c.sx * s)} ${f(c.sy * s)}) translate(${-px} ${-py})`);

    const open = Math.max(0.06, (1 - Math.min(1, Math.max(0, c.squint))) * (1 - 0.94 * this.blink));
    const es = Math.max(0.2, c.eyeScale);
    const yaw = clamp1(c.gazeX) * MAX_YAW, pitch = clamp1(c.gazeY) * MAX_PITCH;
    const t = turn(yaw, pitch);
    const o = [0, 0];

    // listening: the effect behind the character, and the tail wags with your voice
    const listen = Math.max(0, Math.min(1, c.listen));
    this.effect.update({
      time: this.time, dt: this.dt, listen, level: this.level, onset: this.onset,
      cx: cx + c.x * unit, cy: cy + c.y * unit, unit: unit * s, yaw, pitch,
    });
    const wag = listen * (0.035 + this.level * 0.16) * this.motion() * Math.sin(this.time * WAG_SPEED);

    // body: only what's behind the head moves; skip the work when nothing changed
    const turnKey = `${yaw.toFixed(4)} ${pitch.toFixed(4)} ${wag.toFixed(4)}`;
    if (this.hasBehind && turnKey !== this.lastTurnKey) {
      const src = this.outline.pts, dst = this.outlineOut;
      for (let i = 0; i < this.behind.length; i++) {
        const x = src[i * 2], y = src[i * 2 + 1], w = this.behind[i];
        if (w === 0) { dst[i * 2] = x; dst[i * 2 + 1] = y; continue; }
        behindHead(t, (x - cx) / unit, (y - cy) / unit, w, BEHIND_DEPTH, o);
        // wag: swing the tail around the head, more toward its tip
        const a = wag * w, ca = Math.cos(a), sa = Math.sin(a);
        dst[i * 2] = cx + (o[0] * ca - o[1] * sa) * unit;
        dst[i * 2 + 1] = cy + (o[0] * sa + o[1] * ca) * unit;
      }
      const d = toPath(this.outline, dst);
      this.bodyPath.setAttribute('d', d);
      this.clipPath.setAttribute('d', d);
    }
    this.lastTurnKey = turnKey;

    // eyes: blink/squint in the eye's own frame, then paint the result onto the sphere
    for (const eye of this.eyes) {
      const src = eye.pts.pts, dst = eye.out;
      for (let j = 0; j < src.length; j += 2) {
        const x = eye.cx + (src[j] - eye.cx) * es;
        const y = eye.cy + (src[j + 1] - eye.cy) * es * open;
        onSphere(t, (x - cx) / unit, (y - cy) / unit, o);
        dst[j] = cx + o[0] * unit;
        dst[j + 1] = cy + o[1] * unit;
      }
      eye.el.setAttribute('d', toPath(eye.pts, dst));
      // fade as the eye turns away past the rim
      const z = onSphere(t, (eye.cx - cx) / unit, (eye.cy - cy) / unit, o);
      eye.el.setAttribute('opacity', Math.max(0, Math.min(1, z / 0.22)).toFixed(2));
    }
  }
}
