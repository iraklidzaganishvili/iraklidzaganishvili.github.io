/**
 * The lake: a mirror of the camp that moves. One quad with its own small WebGL canvas, lit by the same lights as the cave.
 * For every pixel the slope of the water is worked out, and the point on the bank that this slope shows is looked up in
 * the picture of the camp. So a ring from a drop bends the tent, the flame and the light on the wall alike.
 * Where WebGL is missing, stillWater() paints the same mirror once.
 */
import { drawCone } from './camp';
import { bank, cones, nearShore } from './camp-ground';
import type { Rect, Layout } from './geom';
import type { World } from './world';
import { stalagmite } from './stalagmite';
import type { Ctx } from './pen';

/** x, y on the page, radius and linear colour, as in lamp.ts */
export interface Glow { x: number; y: number; r: number; color: readonly number[] }
export interface Ring { x: number; y: number; born: number; strength: number }
export const RINGS = 8, GLOWS = 5;

const VERTEX = `#version 300 es
in vec2 corner;
uniform vec4 uSize;
out vec2 p;            // px from the left end of the waterline, y down
void main() { p = corner * uSize.xy; gl_Position = vec4(corner.x * 2. - 1., 1. - corner.y * 2., 0., 1.); }`;

const FRAGMENT = `#version 300 es
precision highp float;
in vec2 p;
out vec4 color;
uniform sampler2D uScene;        // what stands on the bank, already lit
uniform vec4 uSize;              // width and depth of the lake, height of the scene, size of the marks
uniform float uTime;
uniform vec4 uRing[${RINGS}];    // x, y, age in seconds, strength
uniform vec4 uPlace[${GLOWS}];   // x, y from the waterline (above it is negative), radius
uniform vec3 uGlow[${GLOWS}];
uniform vec4 uWords;             // the text that lies on the water: x, y, width, height
uniform vec2 uWide;              // how far around it the water stays low, sideways and up

float hash(vec2 i) { vec3 q = fract(vec3(i.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 x) {
  vec2 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + 1.), f.x), f.y) * 2. - 1.;
}
float fall(vec2 way, float R) { float q = length(way) / R; return q > 1. ? 0. : pow(1. - q, 1.7) / (1. + q * q * 3.); }

void main() {
  float k = uSize.w, near = p.y / uSize.y;
  // small waves, drawn out sideways because the surface is seen from low above it; larger towards us
  vec2 w = vec2(p.x * mix(.026, .013, near), p.y * mix(.34, .085, near)) / k;
  vec2 slope = vec2(noise(w + vec2(uTime * .13, 0.)), noise(w * vec2(.8, 1.) + vec2(9.1 - uTime * .1, uTime * .16)));
  slope += .5 * vec2(noise(w * 2.3 - uTime * .17), noise(w * 2.1 + 4. + uTime * .2));
  slope *= .55;

  float crest = 0.;
  for (int i = 0; i < ${RINGS}; i++) {
    vec4 R = uRing[i];
    if (R.w <= 0.) continue;
    vec2 v = (p - R.xy) * vec2(1., 2.5);
    float r = length(v) + .001, front = R.z * 92. * k, wide = (13. + R.z * 24.) * k;
    float a = R.w * exp(-R.z * 1.05) * exp(-pow((r - front) / wide, 2.)) * cos((r - front) * .3 / k);
    slope += v / r * a * 2.6;
    crest += a * .5 * (1. - v.y / r);
  }

  // the point this pixel mirrors; the farther from the bank, the more a slope moves it and the more it smears
  vec2 q = p + slope * vec2(1.2 + p.y * .035, 1.5 + p.y * .085);
  q.y = max(q.y, 0.);
  vec4 seen = vec4(0.);
  for (int i = -2; i <= 2; i++) {
    float y = q.y + float(i) * (.35 + p.y * .02);
    vec2 uv = vec2(q.x / uSize.x, 1. - clamp(y, 0., uSize.z) / uSize.z);
    seen += y > uSize.z ? vec4(0.) : texture(uScene, uv);
  }
  seen *= .2 * (1. - smoothstep(.62, .98, q.y / uSize.z));        // the picture ends somewhere up the wall: fade before that
  vec3 camp = pow(seen.rgb, vec3(2.2));

  // behind the camp stands the wall of the cave, fluted by water, in the same lamps
  float flute = noise(vec2(q.x * .05, q.y * .011) / k) * .6 + noise(vec2(q.x * .13, q.y * .02) / k) * .4;
  vec3 light = vec3(.05, .047, .045), over = vec3(0.);
  float sparkle = 0.;
  for (int i = 0; i < ${GLOWS}; i++) {
    vec4 l = uPlace[i];
    if (l.z <= 0.) continue;
    vec2 up = vec2(q.x - l.x, q.y + l.y);
    light += uGlow[i] * fall(up, l.z) * .62;
    float straight = fall(vec2(p.x - l.x, (p.y - l.y) * 1.5), l.z);
    over += uGlow[i] * straight;                                         // what falls on the water itself
    // a bright point draws a path of glints towards us
    float path = exp(-pow((p.x - l.x + slope.x * 9.) / ((15. + p.y * .09) * k), 2.));
    sparkle += path * smoothstep(.12, .75, slope.y + .25) * exp(-p.y / (78. * k)) * (l.y < 0. ? 1. : 0.) * dot(uGlow[i], vec3(.3));
  }
  vec3 wall = vec3(.33, .19, .062) * (.8 + .42 * flute) * light;
  vec3 mirror = mix(wall, camp, clamp(seen.a, 0., 1.)) + camp * over * .25;

  // looking down on it, water shows itself more than what it mirrors
  float shine = mix(mix(.86, .2, smoothstep(0., .52, near)), mix(.94, .66, near), clamp(seen.a, 0., 1.));
  float net = pow(1. - abs(noise(p * vec2(.022, .05) / k + slope * .5 + uTime * .05)), 5.);
  vec3 body = vec3(.0036, .029, .037) + over * vec3(.012, .05, .05) * (.55 + net * 1.1);
  vec3 c = mix(body, mirror * vec3(.78, .96, 1.02), shine);
  c += sparkle * vec3(1., .72, .38) * .3 + crest * (vec3(.012, .03, .032) + over * .13 + wall * .5);
  c += exp(-p.y * p.y * .45) * (vec3(.05, .09, .09) + light * .22);          // the line where water meets rock

  c = max(c, 0.);                                                            // the trough of a ring can take more than there is

  // text keeps the water dark and even behind it
  vec2 d = max(max(uWords.xy - p, p - uWords.xy - uWords.zw), 0.) / (vec2(uWide.x, uWide.y) * k);
  float words = 1. - smoothstep(0., 1., length(d));
  float lum = dot(c, vec3(.2126, .7152, .0722)), most = exp(mix(log(1.6), log(.058), smoothstep(0., .92, words)));
  c *= most * (1. - exp(-lum / most)) / max(lum, .0001);

  float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
  color = vec4(pow(c, vec3(1. / 2.2)) + (jitter - .5) / 170., 1.);
}`;

const UNIFORMS = ['uSize', 'uTime', 'uRing', 'uPlace', 'uGlow', 'uWords', 'uWide', 'uScene'] as const;

export class Water {
  private at = {} as Record<(typeof UNIFORMS)[number], WebGLUniformLocation | null>;
  private ring = new Float32Array(RINGS * 4);
  private place = new Float32Array(GLOWS * 4);
  private glow = new Float32Array(GLOWS * 3);
  private L!: Layout;
  private ready = false;
  lost = false;

  /** null where WebGL 2 is missing */
  static create(canvas: HTMLCanvasElement): Water | null {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' });
    try { return gl && new Water(gl, canvas); } catch (e) { console.warn(String(e)); return null; }
  }

  private constructor(private gl: WebGL2RenderingContext, private canvas: HTMLCanvasElement) {
    const program = gl.createProgram()!;
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source); gl.compileShader(shader); gl.attachShader(program, shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'shader');
    }
    gl.bindAttribLocation(program, 0, 'corner'); gl.linkProgram(program); gl.useProgram(program);
    for (const name of UNIFORMS) this.at[name] = gl.getUniformLocation(program, name);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
    canvas.addEventListener('webglcontextlost', () => { this.lost = true; });
  }

  /** A new layout: the size of the lake, what it mirrors, and the text that lies on it (from the left end of the waterline). */
  set(L: Layout, depth: number, k: number, scene: HTMLCanvasElement, sceneHeight: number, words: Rect) {
    const { gl, at, canvas } = this, scale = Math.min(devicePixelRatio || 1, L.phone ? 1.6 : 1.25);
    this.L = L;
    canvas.width = Math.round(L.W * scale); canvas.height = Math.round(depth * scale);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, scene);
    gl.uniform1i(at.uScene, 0);
    gl.uniform4f(at.uSize, L.W, depth, sceneHeight, k);
    gl.uniform4f(at.uWords, words.x, words.y, words.w, words.h);
    gl.uniform2f(at.uWide, 250, L.phone ? 96 : 104);
    this.ready = true;
  }

  draw(seconds: number, glows: Glow[], rings: Ring[]) {
    if (!this.ready || this.lost) return;
    const { gl, at, ring, place, glow, L } = this;
    ring.fill(0); place.fill(0);
    rings.forEach((r, i) => ring.set([r.x, r.y, seconds - r.born, seconds - r.born < 4.5 ? r.strength : 0], i * 4));
    glows.slice(0, GLOWS).forEach((g, i) => { place.set([g.x, g.y - L.water, g.r, 0], i * 4); glow.set(g.color, i * 3); });
    gl.uniform1f(at.uTime, seconds); gl.uniform4fv(at.uRing, ring); gl.uniform4fv(at.uPlace, place); gl.uniform3fv(at.uGlow, glow);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}

/** The bank as the lake sees it: its rock and the foot of the stalagmite in the light of the camp, and the camp on it. */
export function mirrorPicture(L: Layout, top: number, camp: HTMLImageElement, glows: Glow[]): HTMLCanvasElement {
  const h = L.water - top, scale = Math.min(devicePixelRatio || 1, 1.5), ground = bank(L);
  const sheet = () => { const canvas = document.createElement('canvas'); canvas.width = Math.round(L.W * scale); canvas.height = Math.round(h * scale); const c = canvas.getContext('2d')!; c.setTransform(scale, 0, 0, scale, 0, -top * scale); return { canvas, c }; };
  const rock = sheet(), out = sheet();
  for (const item of stalagmite({ L } as World)) item.draw(rock.c as unknown as Ctx);
  for (const cone of cones(L)) drawCone(rock.c as unknown as Ctx, cone);
  const edge = (part: number) => { rock.c.beginPath(); for (let x = -10; x <= L.W + 10; x += 5) rock.c.lineTo(x, L.water + 4 - (L.water + 4 - ground(x)) * part); };
  const fill = (part: number, color: string) => { edge(part); rock.c.lineTo(L.W + 10, L.water + 4); rock.c.lineTo(-10, L.water + 4); rock.c.fillStyle = color; rock.c.fill(); };
  fill(1, '#cfa95f'); fill(0.62, '#a87a38'); fill(0.3, '#b88f4a');           // the beds of the rock, as limestone.ts has them here
  edge(1); rock.c.strokeStyle = '#2e2019'; rock.c.lineWidth = 2.6; rock.c.stroke();

  const { c, canvas } = out;
  c.drawImage(rock.canvas, 0, top, L.W, h);
  const light = sheet();
  light.c.fillStyle = '#231911'; light.c.fillRect(0, top, L.W, h); light.c.globalCompositeOperation = 'lighter';
  for (const g of glows) {
    const r = light.c.createRadialGradient(g.x, g.y, 0, g.x, g.y, g.r), [red, green, blue] = g.color.map(v => Math.min(255, v ** 0.6 * 138));
    r.addColorStop(0, `rgba(${red},${green},${blue},1)`); r.addColorStop(0.35, `rgba(${red},${green},${blue},.42)`); r.addColorStop(1, `rgba(${red},${green},${blue},0)`);
    light.c.fillStyle = r; light.c.fillRect(0, top, L.W, h);
  }
  c.globalCompositeOperation = 'multiply'; c.drawImage(light.canvas, 0, top, L.W, h);
  c.globalCompositeOperation = 'destination-in'; c.drawImage(rock.canvas, 0, top, L.W, h);
  c.globalCompositeOperation = 'source-over'; c.drawImage(camp, 0, top, L.W, h);
  return canvas;
}

/** The mirror without WebGL: painted once, row by row, each row pushed a little to the side. */
export function stillWater(canvas: HTMLCanvasElement, L: Layout, depth: number, scene: HTMLCanvasElement, sceneHeight: number, glows: Glow[], words: Rect) {
  const scale = Math.min(devicePixelRatio || 1, 1.5), c = canvas.getContext('2d');
  canvas.width = Math.round(L.W * scale); canvas.height = Math.round(depth * scale);
  if (!c) return;
  c.setTransform(scale, 0, 0, scale, 0, 0);
  const g = c.createLinearGradient(0, 0, 0, depth);
  g.addColorStop(0, '#1d1b14'); g.addColorStop(0.5, '#10201f'); g.addColorStop(1, '#0a1719');
  c.fillStyle = g; c.fillRect(0, 0, L.W, depth);
  for (const l of glows) {
    const y = L.water - l.y, r = c.createRadialGradient(l.x, y, 0, l.x, y, l.r * 0.8), rgb = l.color.map(v => Math.min(255, v * 90)).join();
    r.addColorStop(0, `rgba(${rgb},.42)`); r.addColorStop(1, `rgba(${rgb},0)`);
    c.fillStyle = r; c.fillRect(0, 0, L.W, depth);
  }
  const s = scene.height / sceneHeight, step = 1.5, end = Math.min(depth, sceneHeight);
  for (let y = 0; y < end; y += step) {
    const push = (Math.sin(y * 0.21) + Math.sin(y * 0.083 + 2) * 0.8 + Math.sin(y * 0.47 + 1) * 0.35) * (0.3 + y * 0.011);
    c.globalAlpha = 0.8 * (1 - 0.6 * y / depth) * Math.min(1, (end - y) / (end * 0.45));
    c.drawImage(scene, 0, Math.max(0, (sceneHeight - y - step) * s), scene.width, step * s, push, y, L.W, step + 0.4);
  }
  // the painted dark lies on the bank above, so it lies on its mirror too
  const shade = c.createLinearGradient(0, 0, 0, sceneHeight * 0.26);
  shade.addColorStop(0, 'rgba(24,14,7,.62)'); shade.addColorStop(0.5, 'rgba(24,14,7,.5)'); shade.addColorStop(1, 'rgba(24,14,7,0)');
  c.globalAlpha = 1; c.fillStyle = shade; c.fillRect(0, 0, L.W, sceneHeight * 0.26);
  c.drawImage(softPatch(words.w + 32, words.h + 20, 52), words.x - 16 - 52, words.y - 10 - 52);
}

/** The dark under the words, `soft` px wide at its edges. Two gradients, one times the other: Safari has no blur on a canvas. */
function softPatch(w: number, h: number, soft: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas'), c = canvas.getContext('2d')!;
  canvas.width = Math.ceil(w + 2 * soft); canvas.height = Math.ceil(h + 2 * soft);
  const across = c.createLinearGradient(0, 0, canvas.width, 0), down = c.createLinearGradient(0, 0, 0, canvas.height);
  for (const [gradient, length] of [[across, canvas.width], [down, canvas.height]] as const)
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      const at = Math.min(0.5, 2 * soft * t / length), dark = `rgba(8,20,22,${t * t * (3 - 2 * t)})`;
      gradient.addColorStop(at, dark); gradient.addColorStop(1 - at, dark);
    }
  c.globalAlpha = 0.72; c.fillStyle = across; c.fillRect(0, 0, canvas.width, canvas.height);
  c.globalAlpha = 1; c.globalCompositeOperation = 'destination-in';
  c.fillStyle = down; c.fillRect(0, 0, canvas.width, canvas.height);
  return canvas;
}

/** The outline of the lake for clip-path: straight along the bank, uneven on our side. */
export function lakeOutline(L: Layout, depth: number): string {
  const shore = nearShore(L);
  let d = `M0 1L${L.W} 1`;
  for (let x = L.W; x > -6; x -= 6) d += `L${x} ${Math.min(depth, shore(x) - L.water).toFixed(1)}`;
  return `path("${d}Z")`;
}
