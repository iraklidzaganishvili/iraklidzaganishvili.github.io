/** The light in the cave. One quad per piece of the drawing, lit per pixel: relief from the height of the rock, shadows by walking towards each lamp. */
import type { Layout } from './world/geom';

/** x,y in page px, z how far it hangs in front of the rock, r where it ends, color as linear light. `shadow: false` is a soft glow, and much cheaper. */
export interface Light { x: number; y: number; z: number; r: number; color: [number, number, number]; shadow?: boolean }
export const MAX_LIGHTS = 8;

const VERTEX = `#version 300 es
in vec2 corner;
uniform vec2 uTile;      // top and height of this piece, page px
uniform vec2 uView;      // width and height of the canvas, page px
uniform float uTop;      // top of the canvas, page px
out vec2 page, uv;
void main() {
  page = vec2(corner.x * uView.x, uTile.x + uTile.y * corner.y);
  uv = corner;
  gl_Position = vec4(corner.x * 2. - 1., 1. - (page.y - uTop) / uView.y * 2., 0., 1.);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
in vec2 page, uv;
out vec4 color;
uniform sampler2D uPaint, uRelief, uDetail;
uniform vec3 uBox;                      // top, height and width of the relief, page px
uniform float uDark;                    // the lamp's canvas starts here
uniform float uWater, uDepth, uTime;    // surface of the lake, depth of the cave, seconds
uniform int uCount;
uniform vec4 uPlace[${MAX_LIGHTS}];     // x, y, z, radius
uniform vec4 uGlow[${MAX_LIGHTS}];      // color, casts shadows

// height of the rock, how low the light stays because of text, daylight; see world/relief.ts. "blur" picks a smaller copy
vec3 relief(vec2 p, float blur) { return textureLod(uRelief, vec2(p.x / uBox.z, (p.y - uBox.x) / uBox.y), blur).rgb; }
float height(vec2 p) { return relief(p, 0.).r; }

// the back wall is fluted by water, the cut face is broken along its beds; two scales, so the tile never shows
vec2 grain(vec2 p, float face) {
  vec4 a = texture(uDetail, p / 512.) - .5, b = texture(uDetail, (p.yx * vec2(-1., 1.) * .23 + p * .29) / 512. + .37) - .5;
  return mix(a.rg * 3.4 + b.rg * 2.1, a.ba * 2.1 + b.ba * 1.2, face);
}

void main() {
  vec3 r = relief(page, 0.);
  float face = smoothstep(.72, .92, r.r), h = r.r * uDepth, words = r.g, day = r.b;
  bool water = face < .5 && page.y > uWater;

  vec2 at = uv;
  if (water) at.x += sin(page.y * .16 + uTime * .9) * 1.6 / uBox.z;
  vec3 paint = pow(texture(uPaint, at).rgb, vec3(2.2));
  // the first of the dusk is painted already, see inPaint() in world/dusk.ts
  paint /= mix(max(day, .5), 1., smoothstep(uDark + 150., uDark + 260., page.y));
  // pale beds hold the last of the daylight, dark ones lose it first, so its edge runs along the beds
  float even = day;
  day = clamp(day + (dot(paint, vec3(.3, .5, .2)) - .42) * 1.5 * day * (1. - day), 0., 1.);

  float e = 3.2;
  vec2 slope = vec2(height(page + vec2(e, 0.)) - height(page - vec2(e, 0.)), height(page + vec2(0., e)) - height(page - vec2(0., e))) * uDepth / (2. * e);
  vec3 normal = normalize(vec3(-clamp(slope, -2.4, 2.4) - grain(page, face) * (1. - .55 * words) * .62, 1.));

  // what is left without a lamp; pale things (rope, calcite) and the red of the rope catch the last of the light
  float pale = max(smoothstep(.5, .9, dot(paint, vec3(.3, .5, .2))), 1.6 * smoothstep(.42, .56, paint.r - max(paint.g, paint.b)));
  vec3 light = mix(vec3(.74, .9, 1.06), vec3(1.02, 1., .97), day) * day * mix(.045, 1., face) + vec3(.062, .057, .055) * (1. - day * .7) * (1. + 4.6 * pale * (1. - .6 * words));

  float grit = fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453);
  float hush = exp(-2.25 * words);                         // text keeps the lamp low, evenly to the eye over the whole way out
  for (int i = 0; i < uCount; i++) {
    float R = uPlace[i].w;
    vec3 way = vec3(uPlace[i].xy - page, uPlace[i].z - h);
    float flat_ = length(way.xy);
    if (flat_ > R) continue;
    vec3 dir = normalize(way);
    float fall = pow(1. - flat_ / R, 1.7) / (1. + flat_ * flat_ / (R * R) * 3.) * hush;
    float open = 1.;
    if (uGlow[i].w > .5 && fall > .003) {
      // The ray looks at smaller and smaller copies of the relief as its steps get longer. Nothing falls between two
      // steps then, and the edge of a shadow gets softer the farther away the rock is that throws it.
      const float STEPS = 11.;
      float wide = .92 * flat_ / STEPS;                // of the longest step, in points of the relief
      for (float k = .7; k < STEPS; k++) {
        float t = (k + grit * .3) / STEPS, blur = log2(max(wide * t, 1.6));
        t = t * t * .92 + .004;
        float over = relief(page + way.xy * t, blur).r * uDepth - (h + way.z * t);
        open = min(open, 1. - smoothstep(-3., 7. + 44. * t, over));
      }
    }
    float shine = pow(max(dot(normal, normalize(dir + vec3(0., 0., 1.))), 0.), 38.) * ((1. - face) * .22 + .03);
    light += uGlow[i].rgb * fall * open * (max(dot(normal, dir), 0.) * 1.12 + .05);
    paint += shine * fall * open * .10;
    if (water) paint += uGlow[i].rgb * .06 * exp(-pow((page.x - uPlace[i].x) / 60., 2.)) * (.55 + .45 * sin(page.y * .5 + sin(page.x * .07 + uTime) * 2. + uTime * 1.3)) * fall;
  }

  vec3 c = paint * light;
  c /= 1. + max(c - .55, 0.) * .8;
  // under text the brightest rock is pressed down softly, so white letters always stand out from it
  float lum = dot(c, vec3(.2126, .7152, .0722)), most = mix(4., .115, smoothstep(.35, .95, words) * (1. - day));
  c *= most * (1. - exp(-lum / most)) / max(lum, .0001);
  c = pow(c, vec3(1. / 2.2)) + (grit - .5) / 170.;
  // the shaft is dark at once, the rock beside it as soon as it has lost some of its light
  float alpha = smoothstep(uDark, uDark + 90., page.y) * mix(1., smoothstep(0., .3, 1. - even), face);
  color = vec4(c * alpha, alpha);
}`;

const UNIFORMS = ['uTile', 'uView', 'uTop', 'uPaint', 'uRelief', 'uDetail', 'uBox', 'uDark', 'uWater', 'uDepth', 'uTime', 'uCount', 'uPlace', 'uGlow'] as const;

export class Lamp {
  private at = {} as Record<(typeof UNIFORMS)[number], WebGLUniformLocation | null>;
  private tiles = new Map<number, { y: number; h: number; texture: WebGLTexture }>();
  private relief: { y0: number; y1: number; texture: WebGLTexture } | null = null;
  private lost = false;
  private place = new Float32Array(MAX_LIGHTS * 4);
  private glow = new Float32Array(MAX_LIGHTS * 4);
  private top = NaN;

  /**
   * Null where WebGL 2 is missing or the shader does not compile: the page then uses a drawing with the dark painted in.
   * With `whenReady` nobody waits for the compiler: the lamp is not `ready` until then and calls back once. Should the
   * shader fail that late, the canvas reports a lost context.
   */
  static create(whenReady?: () => void): Lamp | null {
    try {
      const lamp = prepared ?? Lamp.order();
      prepared = null;                             // the next one, after a lost context, starts from nothing
      if (!lamp || lamp.lost) return null;
      if (!lamp.compiled) { if (whenReady && lamp.parallel) lamp.whenReady = whenReady; else lamp.begin(); }
      return lamp;
    } catch (e) { console.warn(String(e)); return null; }
  }

  /** Makes the canvas and hands the shader to the graphics driver, without asking for the result. */
  static order(): Lamp | null {
    const canvas = document.createElement('canvas');
    canvas.className = 'lamp';
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: true, powerPreference: 'low-power' });
    return gl && new Lamp(gl, canvas);
  }

  private program: WebGLProgram;
  private shaders: WebGLShader[];
  private parallel: { COMPLETION_STATUS_KHR: number } | null;
  private compiled = false;
  private whenReady = () => {};

  private constructor(private gl: WebGL2RenderingContext, readonly canvas: HTMLCanvasElement) {
    canvas.addEventListener('webglcontextlost', () => { this.lost = true; canvas.remove(); });
    this.program = gl.createProgram()!;
    this.shaders = ([[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const).map(([type, source]) => {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source); gl.compileShader(shader); gl.attachShader(this.program, shader);
      return shader;
    });
    gl.bindAttribLocation(this.program, 0, 'corner'); gl.linkProgram(this.program);
    this.setDetail(new Uint8Array(4).fill(128), 1);
    this.parallel = gl.getExtension('KHR_parallel_shader_compile');
    if (this.parallel) this.watch(this.parallel.COMPLETION_STATUS_KHR);
  }

  /** The only question about a program that does not make the page wait for the compiler is whether it is done. */
  private watch(status: number) {
    if (this.lost || this.compiled) return;
    if (!this.gl.getProgramParameter(this.program, status)) { setTimeout(() => this.watch(status), 30); return; }
    try { this.begin(); this.whenReady(); }
    catch (e) { console.warn(String(e)); this.lost = true; this.gl.getExtension('WEBGL_lose_context')?.loseContext(); }
  }

  private begin() {
    const { gl, program } = this;
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(this.shaders.map(s => gl.getShaderInfoLog(s)).join(' ') || gl.getProgramInfoLog(program) || 'shader');
    gl.useProgram(program);
    for (const name of UNIFORMS) this.at[name] = gl.getUniformLocation(program, name);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.uniform1i(this.at.uPaint, 0); gl.uniform1i(this.at.uRelief, 1); gl.uniform1i(this.at.uDetail, 2);
    this.compiled = true;
  }

  get ready() { return this.compiled && !!this.relief && !this.lost; }

  private picture(unit: number, bmp: ImageBitmap, old?: WebGLTexture): WebGLTexture {
    const { gl } = this, texture = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0 + unit);
    if (old) gl.deleteTexture(old);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
    return texture;
  }
  setTile(index: number, y: number, h: number, bmp: ImageBitmap) { this.tiles.set(index, { y, h, texture: this.picture(0, bmp, this.tiles.get(index)?.texture) }); }
  /** forget pieces of an older, longer page */
  keepTiles(count: number) { for (const [i, t] of this.tiles) if (i >= count) { this.gl.deleteTexture(t.texture); this.tiles.delete(i); } }
  setRelief(y0: number, y1: number, bmp: ImageBitmap) {
    const { gl } = this;
    this.relief = { y0, y1, texture: this.picture(1, bmp, this.relief?.texture) };
    // the smaller copies are for the shadows
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.generateMipmap(gl.TEXTURE_2D);
  }
  setDetail(data: Uint8Array, size = 512) {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.generateMipmap(gl.TEXTURE_2D);
  }

  /** Light the page from `top` down over `height` px. `scale` is canvas pixels per CSS pixel. */
  render(L: Layout, top: number, height: number, scale: number, lights: Light[], time: number) {
    if (!this.relief || !this.ready) return;
    const { gl, at, canvas, place, glow } = this, w = Math.round(L.W * scale), h = Math.round(height * scale);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h);
      canvas.style.width = L.W + 'px'; canvas.style.height = height + 'px';
    }
    // moved with a transform: `top` would lay the page out again on every frame
    if (top !== this.top) { this.top = top; canvas.style.transform = `translate3d(0,${top}px,0)`; }

    // only lights that reach this part of the page
    let n = 0;
    for (const l of lights) if (n < MAX_LIGHTS && l.r > 0 && l.y + l.r > top && l.y - l.r < top + height) {
      place.set([l.x, l.y, l.z, l.r], n * 4); glow.set([...l.color, l.shadow === false ? 0 : 1], n * 4); n++;
    }
    gl.uniform1i(at.uCount, n); gl.uniform4fv(at.uPlace, place); gl.uniform4fv(at.uGlow, glow);
    gl.uniform2f(at.uView, L.W, height); gl.uniform1f(at.uTop, top);
    gl.uniform3f(at.uBox, this.relief.y0, this.relief.y1 - this.relief.y0, L.W);
    gl.uniform1f(at.uDark, L.dark[0]); gl.uniform1f(at.uWater, L.water); gl.uniform1f(at.uDepth, L.phone ? 62 : 104); gl.uniform1f(at.uTime, time);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.relief.texture); gl.activeTexture(gl.TEXTURE0);
    for (const t of this.tiles.values()) if (t.y < top + height && t.y + t.h > top && t.y + t.h > L.dark[0]) {
      gl.bindTexture(gl.TEXTURE_2D, t.texture); gl.uniform2f(at.uTile, t.y, t.h); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  }
}

/**
 * The first lamp is ordered as soon as the text is on the screen, well before the first dark piece needs it. Later the
 * graphics process is busy with the mountain, and even an empty canvas would then hold the page up for 0.3 s.
 */
let prepared: Lamp | null = null;
if ('WebGL2RenderingContext' in window) requestAnimationFrame(() => setTimeout(() => {
  try { prepared = Lamp.order(); } catch { /* create() tries again and says why */ }
}));
