'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { INTENTS, type IntentId } from '@/lib/intent/intents';

// what each understood intent looks like, with a phrase that triggers it
const REACTIONS: Record<IntentId, { example: string; does: string }> = {
  greeting: { example: '“Hi there!”',              does: 'Happy squint and a little hop' },
  question: { example: '“What time is it?”',       does: 'Thinks for a moment, then big curious eyes' },
  excited:  { example: '“This is amazing!”',       does: 'An exclamation, then a bouncy smile' },
  thanks:   { example: '“Thank you so much”',      does: 'A long, warm squint' },
  sad:      { example: '“I had a rough day”',      does: 'Droops down, eyes low' },
  confused: { example: '“Wait, I don’t get it”',   does: 'Squints, thinks, glances around' },
  goodbye:  { example: '“See you later”',          does: 'Shrinks away and pops back' },
  create:   { example: '“Draw me a cat”',          does: 'Spins up, ready to make something' },
  story:    { example: '“I went to the park”',     does: 'A small nod or notification badge' },
};

const STEPS = [
  'Tap the character (or press Space) to start listening, tap again to stop. Hold it to talk only while pressed.',
  'Your voice is turned into text right in your browser by Whisper, a speech-to-text model. Nothing is sent to a server.',
  'A second small model (DeBERTa) reads each phrase and guesses what you meant, from the list below.',
  'The character reacts to that meaning, and the label shows under it. Its eyes follow your cursor the whole time.',
];

type Phase = 'closed' | 'open' | 'closing';

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The "i" button beside the character picker, and the panel it opens. */
export default function InfoPanel() {
  // 'closing' keeps the panel mounted while its exit animation plays
  const [phase, setPhase] = useState<Phase>('closed');
  const open = phase === 'open';
  const panelId = useId();
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);

  const close = () => setPhase(p => (p === 'open' ? (reducedMotion() ? 'closed' : 'closing') : p));
  const toggle = () => (phase === 'open' ? close() : setPhase('open'));

  // grow out of the "i" button: put the transform origin under its centre
  useLayoutEffect(() => {
    const p = panel.current, b = button.current;
    if (phase !== 'open' || !p || !b) return;
    const btn = b.getBoundingClientRect();
    const left = (window.innerWidth - p.offsetWidth) / 2;   // panel is centred; measure without its transform
    p.style.setProperty('--origin-x', `${btn.left + btn.width / 2 - left}px`);
  }, [phase]);

  // close on Escape or on a click anywhere outside
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      close();
      button.current?.focus();
    };
    const down = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) close();
    };
    document.addEventListener('keydown', key);
    document.addEventListener('pointerdown', down);
    return () => {
      document.removeEventListener('keydown', key);
      document.removeEventListener('pointerdown', down);
    };
  }, [open]);

  return (
    <div className="info" ref={wrap}>
      <button
        ref={button}
        type="button"
        className="info-btn"
        aria-label="How BirdBot works"
        title="How BirdBot works"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={toggle}
      >
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <circle cx="10" cy="10" r="8.25" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <circle cx="10" cy="6.4" r="1.1" fill="currentColor" />
          <rect x="9.25" y="8.6" width="1.5" height="5.6" rx="0.75" fill="currentColor" />
        </svg>
      </button>

      {phase !== 'closed' && (
        <section
          ref={panel}
          id={panelId}
          className={`info-panel${phase === 'closing' ? ' closing' : ''}`}
          role="dialog"
          aria-label="How BirdBot works"
          onAnimationEnd={e => {
            if (e.target === e.currentTarget && phase === 'closing') setPhase('closed');
          }}
        >
          <h2>How BirdBot works</h2>
          <ol className="info-steps">
            {STEPS.map(s => <li key={s}>{s}</li>)}
          </ol>

          <h3>What it reacts to</h3>
          <ul className="info-intents">
            {INTENTS.map(i => (
              <li key={i.id}>
                <span className="info-tag">{i.caption}</span>
                <span className="info-text">
                  <span className="info-does">{REACTIONS[i.id].does}</span>
                  <span className="info-example">{REACTIONS[i.id].example}</span>
                </span>
              </li>
            ))}
          </ul>

          <h3>Also</h3>
          <ul className="info-notes">
            <li>Pick a character with the icons. Each one reacts in its own way, and your pick is remembered.</li>
            <li>While listening, the colours pulse with how loud you are.</li>
            <li><b>Copy</b> copies everything you said. <b>Clear</b> wipes it.</li>
            <li>The first visit downloads the models (about 290 MB). After that they load from cache.</li>
          </ul>
        </section>
      )}
    </div>
  );
}
