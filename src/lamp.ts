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
uniform vec2 uDark;                     // daylight starts to fail, daylight is gone
uniform float uWater, uDepth, uTime;    // surface of the lake, depth of the cave, seconds
uniform int uCount;
uniform vec4 uPlace[${MAX_LIGHTS}];     // x, y, z, radius
uniform vec4 uGlow[${MAX_LIGHTS}];      // color, casts shadows

vec3 relief(vec2 p) { return texture(uRelief, vec2(p.x / uBox.z, (p.y - uBox.x) / uBox.y)).rgb; }

// the back wall is fluted by water, the cut face is broken along its beds; two scales, so the tile never shows
vec2 grain(vec2 p, float face) {
  vec4 a = texture(uDetail, p / 512.) - .5, b = texture(uDetail, (p.yx * vec2(-1., 1.) * .23 + p * .29) / 512. + .37) - .5;
  return mix(a.rg * 3.4 + b.rg * 2.1, a.ba * 2.1 + b.ba * 1.2, face);
}

void main() {
  vec3 r = relief(page);
  float face = smoothstep(.72, .92, r.r), h = r.r * uDepth;
  float words = mix(r.b, r.g, face);                      // 1 where text stands on this surface
  float day = 1. - smoothstep(uDark.x, uDark.y, page.y);
  bool water = face < .5 && page.y > uWater;

  vec2 at = uv;
  if (water) at.x += sin(page.y * .16 + uTime * .9) * 1.6 / uBox.z;
  vec3 paint = pow(texture(uPaint, at).rgb, vec3(2.2));

  float e = 3.2;
  vec2 slope = vec2(relief(page + vec2(e, 0.)).r - relief(page - vec2(e, 0.)).r, relief(page + vec2(0., e)).r - relief(page - vec2(0., e)).r) * uDepth / (2. * e);
  vec3 normal = normalize(vec3(-clamp(slope, -2.4, 2.4) - grain(page, face) * (1. - .55 * words) * .62, 1.));

  // what is left without a lamp; pale things (rope, calcite) and the red of the rope catch the last of the light
  float pale = max(smoothstep(.5, .9, dot(paint, vec3(.3, .5, .2))), 1.6 * smoothstep(.42, .56, paint.r - max(paint.g, paint.b)));
  vec3 light = vec3(1.02, 1., .97) * day * mix(.045, 1., face) + vec3(.062, .057, .055) * (1. - day * .7) * (1. + 4.6 * pale * (1. - .6 * words));

  float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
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
      const int STEPS = 16;
      for (int k = 1; k <= STEPS; k++) {
        float t = (float(k) - jitter) / float(STEPS);
        t = t * t * .92 + .008;
        float over = relief(page + way.xy * t).r * uDepth - (h + way.z * t);
        open = min(open, 1. - smoothstep(-2., 6. + 40. * t, over));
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
  c = pow(c, vec3(1. / 2.2)) + (jitter - .5) / 170.;
  float alpha = smoothstep(uDark.x, uDark.x + 130., page.y);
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

  /** null where WebGL 2 is missing or the shader does not compile: the page then uses a drawing with the dark painted in */
  static create(): Lamp | null {
    try {
      const canvas = document.createElement('canvas');
      canvas.className = 'lamp';
      const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: true, powerPreference: 'low-power' });
      return gl && new Lamp(gl, canvas);
    } catch (e) { console.warn(String(e)); return null; }
  }

  private constructor(private gl: WebGL2RenderingContext, readonly canvas: HTMLCanvasElement) {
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
    gl.uniform1i(this.at.uPaint, 0); gl.uniform1i(this.at.uRelief, 1); gl.uniform1i(this.at.uDetail, 2);
    this.setDetail(new Uint8Array(4).fill(128), 1);
    canvas.addEventListener('webglcontextlost', () => { this.lost = true; canvas.remove(); });
  }

  get ready() { return !!this.relief && !this.lost; }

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
  setRelief(y0: number, y1: number, bmp: ImageBitmap) { this.relief = { y0, y1, texture: this.picture(1, bmp, this.relief?.texture) }; }
  setDetail(data: Uint8Array, size = 512) {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.generateMipmap(gl.TEXTURE_2D);
  }

  /** Light the page from `top` down over `height` px. `scale` is canvas pixels per CSS pixel. */
  render(L: Layout, top: number, height: number, scale: number, lights: Light[], time: number) {
    if (!this.relief || this.lost) return;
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
    gl.uniform2f(at.uDark, ...L.dark); gl.uniform1f(at.uWater, L.water); gl.uniform1f(at.uDepth, L.phone ? 62 : 104); gl.uniform1f(at.uTime, time);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.relief.texture); gl.activeTexture(gl.TEXTURE0);
    for (const t of this.tiles.values()) if (t.y < top + height && t.y + t.h > top && t.y + t.h > L.dark[0]) {
      gl.bindTexture(gl.TEXTURE_2D, t.texture); gl.uniform2f(at.uTile, t.y, t.h); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  }
}
