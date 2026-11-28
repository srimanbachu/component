'use client';

import { useEffect, useImperativeHandle, useRef, type ReactNode, type Ref } from 'react';
import { LogoAnimator } from '@/lib/characters/LogoAnimator';
import type { LogoSpec } from '@/lib/characters/logos';
import type { MorphBlobHandle } from './MorphBlob';

type Props = {
  ref?: Ref<MorphBlobHandle>;
  spec: LogoSpec;
  listening: boolean;
  children?: ReactNode;
};

/** A logo animated as a character. Same handle as MorphBlob, so the two are interchangeable. */
export default function LogoCharacter({ ref, spec, listening, children }: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const anim = useRef<LogoAnimator | null>(null);

  useEffect(() => {
    const a = new LogoAnimator(svgRef.current!, spec);
    anim.current = a;
    a.start();
    return () => { a.destroy(); anim.current = null; };
  }, [spec]);

  useEffect(() => { anim.current?.setListening(listening); }, [listening, spec]);

  useImperativeHandle(ref, () => ({
    setListening: v => anim.current?.setListening(v),
    setLevel: v => anim.current?.setLevel(v),
    react: r => anim.current?.react(r),
    press: deep => anim.current?.press(deep),
    release: () => anim.current?.release(),
  }), []);

  return (
    <div className={`blob-wrap${listening ? ' listening' : ''}`}>
      <svg ref={svgRef} className="blob" aria-hidden="true" />
      {children}
    </div>
  );
}
