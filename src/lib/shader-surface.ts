// A full-canvas fragment shader, drawn one fragment per dither cell. The canvas
// holds one pixel per cell and CSS scales it up with nearest-neighbour sampling,
// so a 1440x900 screen at 3px cells shades 144k fragments instead of 5M.

// Threshold from an 8x8 ordered (Bayer) matrix, in (0, 1), for a cell position.
// Built by interleaving three 2x2 patterns, coarsest last.
export const BAYER_GLSL = `
float bayer8(vec2 cell) {
  float sum = 0.0;
  float weight = 16.0;
  for (int i = 0; i < 3; i++) {
    vec2 bit = mod(cell, 2.0);
    sum += mod(2.0 * bit.x + 3.0 * bit.y, 4.0) * weight;
    cell = floor(cell / 2.0);
    weight /= 4.0;
  }
  return (sum + 0.5) / 64.0;
}`;

const VERTEX = `
attribute vec2 position;
varying vec2 vUv;
void main() {
  vUv = position * 0.5 + 0.5;
  gl_Position = vec4(position, 0.0, 1.0);
}`;

type Uniforms = Record<string, number | [number, number] | [number, number, number]>;

interface ShaderSurface {
  // Fits the drawing buffer to a CSS size.
  resize(width: number, height: number): void;
  draw(uniforms: Uniforms): void;
  dispose(): void;
}

// Returns null where WebGL is unavailable; callers keep their CSS fallback.
function createShaderSurface(canvas: HTMLCanvasElement, fragment: string, cellPx: number): ShaderSurface | null {
  const gl = canvas.getContext('webgl', { antialias: false, depth: false, premultipliedAlpha: true, powerPreference: 'low-power' });
  if (!gl) return null;

  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    if (!gl.isContextLost()) console.error('[shader]', gl.getProgramInfoLog(program));
    return null;
  }
  gl.useProgram(program);

  // One triangle that covers the whole viewport.
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, 'position');
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

  const locations = new Map<string, WebGLUniformLocation | null>();

  return {
    resize(width, height) {
      const columns = Math.max(1, Math.ceil(width / cellPx));
      const rows = Math.max(1, Math.ceil(height / cellPx));
      if (canvas.width === columns && canvas.height === rows) return;
      canvas.width = columns;
      canvas.height = rows;
      // Whole cells only, so every dot stays square; the parent clips the excess.
      canvas.style.width = `${columns * cellPx}px`;
      canvas.style.height = `${rows * cellPx}px`;
      gl.viewport(0, 0, columns, rows);
    },
    draw(uniforms) {
      for (const [name, value] of Object.entries(uniforms)) {
        if (!locations.has(name)) locations.set(name, gl.getUniformLocation(program, name));
        const location = locations.get(name) ?? null;
        if (typeof value === 'number') gl.uniform1f(location, value);
        else if (value.length === 2) gl.uniform2f(location, ...value);
        else gl.uniform3f(location, ...value);
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
    },
  };
}

// These surfaces drift slowly; more frames than this only cost battery.
const FRAME_MS = 1000 / 24;

// Keeps a shader filling the canvas's parent and moving while it is on screen.
// With `still`, it draws the opening frame only. Returns the cleanup.
export function runShader(canvas: HTMLCanvasElement, { fragment, cellPx, still, uniforms }: {
  fragment: string;
  cellPx: number;
  still: boolean;
  uniforms: (seconds: number) => Uniforms;
}): () => void {
  const container = canvas.parentElement;
  if (!container) return () => {};

  let surface = createShaderSurface(canvas, fragment, cellPx);
  let frame = 0;
  let last = 0;
  let clock = 0;

  const draw = () => surface?.draw(uniforms(clock / 1000));
  const tick = (now: number) => {
    frame = requestAnimationFrame(tick);
    if (now - last < FRAME_MS - 1) return;
    // Nothing runs in hidden tabs or off screen; do not jump ahead on return.
    clock += Math.min(now - last, 100);
    last = now;
    draw();
  };
  const restore = () => {
    surface = createShaderSurface(canvas, fragment, cellPx);
    draw();
  };
  const keepContext = (event: Event) => event.preventDefault();

  const size = new ResizeObserver(([entry]) => {
    surface?.resize(entry.contentRect.width, entry.contentRect.height);
    draw();
  });
  const visibility = new IntersectionObserver((entries) => {
    cancelAnimationFrame(frame);
    if (!still && entries[entries.length - 1].isIntersecting) frame = requestAnimationFrame(tick);
  });
  size.observe(container);
  visibility.observe(container);
  canvas.addEventListener('webglcontextlost', keepContext);
  canvas.addEventListener('webglcontextrestored', restore);

  return () => {
    cancelAnimationFrame(frame);
    size.disconnect();
    visibility.disconnect();
    canvas.removeEventListener('webglcontextlost', keepContext);
    canvas.removeEventListener('webglcontextrestored', restore);
    surface?.dispose();
  };
}

// "#a171c1" -> linear-light RGB in 0..1.
export function hexToLinear(hex: string): [number, number, number] {
  const channel = (offset: number) => {
    const value = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return [channel(1), channel(3), channel(5)];
}
