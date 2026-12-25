'use client';

import { useEffect, useRef } from 'react';
import { BAYER_GLSL, createShaderSurface, hexToLinear } from '@/lib/shader-surface';

const CELL_PX = 3;

// Light falling off from the middle, shown purely as the density of dots.
const fragmentShader = `
  precision mediump float;
  uniform vec3 uColor;
  uniform float uStrength;
  varying vec2 vUv;
  ${BAYER_GLSL}

  void main() {
    float distance = length((vUv - 0.5) * 2.0);
    float light = uStrength * pow(max(1.0 - distance, 0.0), 1.25);
    float dot = light > bayer8(floor(gl_FragCoord.xy)) ? 1.0 : 0.0;
    gl_FragColor = vec4(pow(uColor, vec3(1.0 / 2.2)) * dot, dot);
  }
`;

// A still, dithered pool of coloured light. Fills its positioned parent.
export default function DitherGlow({ color, strength = 0.9, className = '' }: {
  color: string;
  strength?: number;
  className?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = canvas?.parentElement;
    if (!canvas || !container) return;
    const surface = createShaderSurface(canvas, fragmentShader, CELL_PX);
    if (!surface) return;

    const observer = new ResizeObserver(([entry]) => {
      surface.resize(entry.contentRect.width, entry.contentRect.height);
      surface.draw({ uColor: hexToLinear(color), uStrength: strength });
    });
    observer.observe(container);
    return () => {
      observer.disconnect();
      surface.dispose();
    };
  }, [color, strength]);

  return (
    <div aria-hidden className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`}>
      <canvas ref={canvasRef} className="[image-rendering:pixelated]" />
    </div>
  );
}
