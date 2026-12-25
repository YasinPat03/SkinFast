'use client';

import { useEffect, useRef } from 'react';
import { useReducedMotion } from '@/lib/reduced-motion';
import { BAYER_GLSL, hexToLinear, runShader } from '@/lib/shader-surface';

const CELL_PX = 3;

// Light falling off from the middle, shown purely as the density of dots. Slow
// bands of brighter and dimmer light flow through it; the outline stays put, so
// the glow never reaches the edge of its box.
const fragmentShader = `
  precision highp float;
  uniform vec3 uColor;
  uniform float uStrength;
  uniform float uTime;
  varying vec2 vUv;
  ${BAYER_GLSL}

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float falloff = pow(max(1.0 - length(p), 0.0), 1.25);
    vec2 bent = p + 0.35 * vec2(sin(p.y * 3.0 + uTime * 0.7), sin(p.x * 2.6 - uTime * 0.5));
    float flow = sin(bent.x * 3.4 + bent.y * 2.2 - uTime * 0.9);
    // Calmer in the middle, where the dots would otherwise merge behind the skin.
    float light = uStrength * falloff * (1.0 + 0.5 * flow * (1.0 - 0.75 * falloff));
    float dot = light > bayer8(floor(gl_FragCoord.xy)) ? 1.0 : 0.0;
    gl_FragColor = vec4(pow(uColor, vec3(1.0 / 2.2)) * dot, dot);
  }
`;

// A dithered pool of slowly moving coloured light. Fills its positioned parent.
export default function DitherGlow({ color, strength = 0.9, className = '' }: {
  color: string;
  strength?: number;
  className?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const still = useReducedMotion();

  useEffect(() => {
    if (!canvasRef.current) return;
    return runShader(canvasRef.current, {
      fragment: fragmentShader,
      cellPx: CELL_PX,
      still,
      uniforms: (seconds) => ({ uColor: hexToLinear(color), uStrength: strength, uTime: seconds }),
    });
  }, [color, strength, still]);

  return (
    <div aria-hidden className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`}>
      <canvas ref={canvasRef} className="[image-rendering:pixelated]" />
    </div>
  );
}
