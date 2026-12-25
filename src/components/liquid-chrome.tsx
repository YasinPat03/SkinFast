"use client";

import { useEffect, useRef } from "react";
import { useBackgroundPaused, useReducedMotion } from "@/lib/background-motion";
import { BAYER_GLSL, createShaderSurface, hexToLinear } from "@/lib/shader-surface";
import { cn } from "@/lib/utils";

// Side of one dither dot in CSS pixels. The wordmark's own pixels are 2 to 4px.
const CELL_PX = 3;
// The field drifts slowly; more frames than this only cost battery.
const FRAME_MS = 1000 / 24;
// Brightness steps the dither chooses between.
const LEVELS = 9;

const fragmentShader = `
  precision highp float;
  uniform float uTime;
  uniform float uTimeScale;
  uniform float uLevels;
  uniform vec3 uColor;
  uniform vec3 uColor2;
  varying vec2 vUv;
  ${BAYER_GLSL}

  // Simplex 2D noise
  vec3 permute(vec3 x) { return mod(((x*34.0)+1.0)*x, 289.0); }

  float snoise(vec2 v){
    const vec4 C = vec4(0.211324865405187, 0.366025403784439,
             -0.577350269189626, 0.024390243902439);
    vec2 i  = floor(v + dot(v, C.yy) );
    vec2 x0 = v -   i + dot(i, C.xx);
    vec2 i1;
    i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
    vec4 x12 = x0.xyxy + C.xxzz;
    x12.xy -= i1;
    i = mod(i, 289.0);
    vec3 p = permute( permute( i.y + vec3(0.0, i1.y, 1.0 ))
    + i.x + vec3(0.0, i1.x, 1.0 ));
    vec3 m = max(0.5 - vec3(dot(x0,x0), dot(x12.xy,x12.xy),
      dot(x12.zw,x12.zw)), 0.0);
    m = m*m ;
    m = m*m ;
    vec3 x = 2.0 * fract(p * C.www) - 1.0;
    vec3 h = abs(x) - 0.5;
    vec3 ox = floor(x + 0.5);
    vec3 a0 = x - ox;
    m *= 1.79284291400159 - 0.85373472095314 * ( a0*a0 + h*h );
    vec3 g;
    g.x  = a0.x  * x0.x  + h.x  * x0.y;
    g.yz = a0.yz * x12.xz + h.yz * x12.yw;
    return 130.0 * dot(m, g);
  }

  void main() {
    vec2 uv = vUv;
    
    // Domain Warping for "Silk/Liquid Metal" look
    // Layer 1: Base Flow
    vec2 q = vec2(0.0);
    q.x = snoise(uv * 1.5 + uTime * uTimeScale);
    q.y = snoise(uv * 1.5 + uTime * (uTimeScale * 1.2));
    
    // Layer 2: Distortion
    vec2 r = vec2(0.0);
    
    r.x = snoise(uv * 2.0 + 1.0 * q + vec2(1.7, 9.2) + uTime * (uTimeScale * 1.5));
    r.y = snoise(uv * 2.0 + 1.0 * q + vec2(8.3, 2.8) + uTime * (uTimeScale * 1.3));
    
    // Final Noise Value (The height/pattern)
    float f = snoise(uv * 3.0 + r);
    
    // Mix factor - swirl the two colors together
    float mixFactor = smoothstep(-1.0, 1.0, f + q.x); // Based on flow height
    
    vec3 col = mix(uColor, uColor2, mixFactor);
    
    // Bump Map / Normals for Lighting
    float eps = 0.001;
    float fx = snoise(uv * 3.0 + r + vec2(eps, 0.0)) - f;
    float fy = snoise(uv * 3.0 + r + vec2(0.0, eps)) - f;
    vec3 normal = normalize(vec3(fx * 20.0, fy * 20.0, 1.0));
    
    // Lighting
    vec3 lightPos = vec3(0.5, 0.5, 2.0);
    vec3 lightDir = normalize(lightPos);
    
    // Diffuse
    float diff = max(dot(normal, lightDir), 0.0);
    
    // Specular (High gloss)
    vec3 viewDir = vec3(0.0, 0.0, 1.0);
    vec3 reflectDir = reflect(-lightDir, normal);
    float spec = pow(max(dot(viewDir, reflectDir), 0.0), 64.0);
    
    // Fresnel / Rim Light
    float fresnel = pow(1.0 - max(dot(normal, viewDir), 0.0), 4.0);
    
    // Combine Lighting
    col = col * (0.6 + 0.4 * diff); // Base color
    col += vec3(1.0) * spec * 0.8; // White intense specular
    col += uColor2 * fresnel * 1.0; // Glowing rim using the secondary color
    
    // Tone mapping to prevent washout
    col = col / (1.0 + col * 0.2);

    // Ordered dither. Only brightness is stepped, so the violet and the grey keep
    // their hue. Steps are even to the eye (square root), while the share of dots
    // on the brighter step is worked out on light itself, which keeps the average
    // brightness of an area equal to that of the smooth image.
    float light = max(dot(col, vec3(0.2126, 0.7152, 0.0722)), 0.00001);
    float low = floor(sqrt(light) * uLevels);
    float lowLight = pow(low / uLevels, 2.0);
    float highLight = pow((low + 1.0) / uLevels, 2.0);
    float share = (light - lowLight) / (highLight - lowLight);
    float stepped = share > bayer8(floor(gl_FragCoord.xy)) ? highLight : lowLight;

    gl_FragColor = vec4(col * stepped / light, 1.0);
  }
`;

interface LiquidChromeProps {
  className?: string;
  speed?: number; // Overall speed of the animation
  timeScale?: number; // Scale of the time-based noise movement
  color?: string;
  color2?: string;
}

export default function LiquidChrome({
  className,
  speed = 0.35,
  timeScale = 0.225,
  color = "#a171c1",
  color2 = "#4A4A4A",
}: LiquidChromeProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // Animation clock in ms. Kept across pauses so the field resumes where it stopped.
  const clock = useRef(0);
  const paused = useBackgroundPaused();
  const reducedMotion = useReducedMotion();
  const still = paused || reducedMotion;

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = canvas?.parentElement;
    if (!canvas || !container) return;

    let surface = createShaderSurface(canvas, fragmentShader, CELL_PX);
    let frame = 0;
    let last = 0;

    const draw = () => surface?.draw({
      uTime: (clock.current / 1000) * speed,
      uTimeScale: timeScale,
      uLevels: LEVELS,
      uColor: hexToLinear(color),
      uColor2: hexToLinear(color2),
    });
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      if (now - last < FRAME_MS - 1) return;
      // Browsers stop calling back in hidden tabs; do not jump ahead on return.
      clock.current += Math.min(now - last, 100);
      last = now;
      draw();
    };
    const restore = () => {
      surface = createShaderSurface(canvas, fragmentShader, CELL_PX);
      draw();
    };
    const keepContext = (event: Event) => event.preventDefault();

    const observer = new ResizeObserver(([entry]) => {
      surface?.resize(entry.contentRect.width, entry.contentRect.height);
      draw();
    });
    observer.observe(container);
    canvas.addEventListener("webglcontextlost", keepContext);
    canvas.addEventListener("webglcontextrestored", restore);
    if (!still) frame = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      canvas.removeEventListener("webglcontextlost", keepContext);
      canvas.removeEventListener("webglcontextrestored", restore);
      surface?.dispose();
    };
  }, [still, speed, timeScale, color, color2]);

  return (
    <div className={cn("pointer-events-none absolute inset-0 overflow-hidden", className)}>
      <canvas ref={canvasRef} className="[image-rendering:pixelated]" />
    </div>
  );
}
