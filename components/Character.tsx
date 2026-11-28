'use client';

import type { ReactNode, Ref } from 'react';
import MorphBlob, { type MorphBlobHandle } from './MorphBlob';
import LogoCharacter from './LogoCharacter';
import { LOGOS } from '@/lib/characters/logos';

export type CharacterHandle = MorphBlobHandle;

export const CHARACTERS = [
  { id: 'blob', name: 'Blob' },
  { id: 'round', name: 'Round logo' },
  { id: 'tail', name: 'Tail logo' },
] as const;
export type CharacterId = (typeof CHARACTERS)[number]['id'];

export const isCharacterId = (v: unknown): v is CharacterId => CHARACTERS.some(c => c.id === v);

type Props = {
  ref?: Ref<CharacterHandle>;
  id: CharacterId;
  listening: boolean;
  children?: ReactNode;
};

/** The character on stage: the morphing blob or one of the logos, all driven the same way. */
export default function Character({ ref, id, listening, children }: Props) {
  // key forces a fresh animator when switching, so no state leaks between characters
  return id === 'blob'
    ? <MorphBlob key={id} ref={ref} listening={listening}>{children}</MorphBlob>
    : <LogoCharacter key={id} ref={ref} spec={LOGOS[id]} listening={listening}>{children}</LogoCharacter>;
}

/** Small static picture of a character, for the picker. */
export function CharacterThumb({ id }: { id: CharacterId }) {
  if (id === 'blob') {
    return (
      <svg viewBox="0 0 40 40" aria-hidden="true">
        <circle cx="20" cy="20" r="15" fill="currentColor" />
        <rect x="13.5" y="14" width="4.4" height="10" rx="2.2" fill="#fff" />
        <rect x="22.1" y="14" width="4.4" height="10" rx="2.2" fill="#fff" />
      </svg>
    );
  }
  const s = LOGOS[id];
  // crop tighter than the stage view so the thumbnail fills its button
  const pad = s.view[2] * 0.2;
  const box = [s.view[0] + pad, s.view[1] + pad, s.view[2] - pad * 2, s.view[2] - pad * 2].join(' ');
  return (
    <svg viewBox={box} aria-hidden="true">
      <path d={s.body} fill="currentColor" />
      {s.eyes.map((e, i) => <path key={i} d={e.d} fill="#fff" />)}
    </svg>
  );
}
