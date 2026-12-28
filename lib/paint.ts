// Draws the opening with WebGL2: a solid golfer, its shadow, and the sheet of air the club went through.
import { ballSolid, BALL, bodySolid, bones, camera, clubSolid, PARTS, sheet, type Matrix, type Solid, type View } from "./stage";
import { POSE } from "./demo";

const HEAD = `#version 300 es
precision highp float;
`;
const SOLID_V = `${HEAD}
layout(location=0) in vec3 at; layout(location=1) in vec3 way;
uniform mat4 cam; uniform bool shadow;
out vec3 n; out vec3 p;
void main() {
  p = at; n = way;
  if (shadow) p = vec3(at.x + at.y * 0.42, 0.0, at.z - at.y * 0.3);
  gl_Position = cam * vec4(p, 1.0);
}`;
const SOLID_F = `${HEAD}
in vec3 n; in vec3 p; out vec4 ink;
uniform bool shadow; uniform vec3 eye; uniform vec3 dark; uniform vec3 lit; uniform vec3 rim; uniform float show;
void main() {
  if (shadow) { float a = 0.13 * show; ink = vec4(dark * a, a); return; }
  vec3 N = normalize(n); vec3 V = normalize(eye - p);
  if (dot(N, V) < 0.0) N = -N;
  float sun = smoothstep(-0.15, 1.0, dot(N, normalize(vec3(-0.55, 0.75, 0.5))));
  float edge = pow(1.0 - max(dot(N, V), 0.0), 3.5);
  vec3 c = mix(dark, lit, sun * sun * 0.85);
  c = mix(c, rim, edge * 0.42);
  ink = vec4(c * show, show);
}`;
const N = PARTS.shirt + PARTS.trousers + PARTS.skin + PARTS.white;
// The body is not a mesh. It is a distance to soft shapes, walked along each line of sight from
// just outside, so that shoulders grow out of a chest and there is no seam at any size.
const BODY_V = `${HEAD}
layout(location=0) in vec3 at;
uniform mat4 cam; out vec3 p;
void main() { p = at; gl_Position = cam * vec4(at, 1.0); }`;
const BODY_F = `${HEAD}
in vec3 p; out vec4 ink;
uniform vec4 a[${N}]; uniform vec4 b[${N}];
uniform vec3 side; uniform vec3 up; uniform vec3 brow; uniform vec3 hem; uniform vec3 spine; uniform vec3 shirt[2];
uniform vec3 eye; uniform vec3 dark; uniform vec3 lit; uniform vec3 white; uniform vec3 shade; uniform vec3 room; uniform float show; uniform float dot_;
float cone(vec3 q, vec4 a, vec4 b) {
  vec3 pa = q - a.xyz, ba = b.xyz - a.xyz;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h) - mix(a.w, b.w, h);
}
float melt(float x, float y, float k) { float h = max(k - abs(x - y), 0.0) / k; return min(x, y) - h * h * k * 0.25; }
// How far to the shirt, the trousers, the skin and the white things.
vec4 body(vec3 q) {
  float s = cone(q, a[0], b[0]);
  for (int i = 1; i < 4; i++) s = melt(s, cone(q, a[i], b[i]), 9.0);
  s = max(s, -dot(q - hem, spine));
  s = melt(s, cone(q, a[4], b[4]), 8.0);
  s = melt(s, cone(q, a[5], b[5]), 8.0);
  float t = cone(q, a[6], b[6]);
  t = melt(t, melt(cone(q, a[7], b[7]), cone(q, a[8], b[8]), 2.0), 5.0);
  t = min(t, min(cone(q, a[9], b[9]), cone(q, a[10], b[10])));
  float k = melt(cone(q, a[11], b[11]), cone(q, a[12], b[12]), 3.0);
  for (int i = 13; i < 17; i++) k = min(k, cone(q, a[i], b[i]));
  float w = min(cone(q, a[17], b[17]), cone(q, a[18], b[18]));
  w = max(w, -q.y);
  w = min(w, cone(q, a[19], b[19]));
  float cap = max(cone(q, a[20], b[20]), -dot(q - brow, up));
  vec3 f = q - a[21].xyz; f -= side * clamp(dot(f, side), -5.6, 5.6) * (1.0 - 0.25 * smoothstep(0.0, 9.0, length(f)));
  cap = melt(cap, cone(a[21].xyz + f, a[21], b[21]), 1.5);
  return vec4(s, t, k, min(w, cap));
}
float gap(vec3 q) { vec4 d = body(q); return min(min(d.x, d.y), min(d.z, d.w)); }
void main() {
  vec3 ray = normalize(p - eye); vec3 q = p;
  float near = 1e3, d = 0.0, far = 0.0;
  for (int i = 0; i < 80; i++) {
    d = gap(q);
    near = min(near, d);
    if (abs(d) < 0.03 || far > 90.0) break; // starting inside a fold, it backs out
    q += ray * d; far += d;
  }
  // How much of this dot the body covers, for a smooth edge.
  float cover = d < 0.12 ? 1.0 : clamp(1.0 - near / dot_, 0.0, 1.0);
  if (cover <= 0.0) { ink = vec4(0.0); return; }
  vec2 e = vec2(0.12, -0.12);
  vec3 n = normalize(e.xyy * gap(q + e.xyy) + e.yyx * gap(q + e.yyx) + e.yxy * gap(q + e.yxy) + e.xxx * gap(q + e.xxx));
  vec3 sunny = normalize(vec3(-0.55, 0.75, 0.5));
  float sun = clamp(dot(n, sunny), 0.0, 1.0);
  float open_ = clamp(0.35 + 0.65 * gap(q + n * 6.0) / 6.0, 0.0, 1.0) * clamp(0.5 + 0.5 * gap(q + n * 2.0) / 2.0, 0.0, 1.0);
  float under = 1.0;
  float walk = 1.5;
  for (int i = 0; i < 12; i++) { float h = gap(q + n * 0.6 + sunny * walk); under = min(under, 5.0 * h / walk); walk += clamp(h, 1.5, 8.0); }
  sun *= clamp(under, 0.0, 1.0);
  float edge = pow(1.0 - clamp(dot(n, -ray), 0.0, 1.0), 4.0);
  vec4 is = body(q);
  float least = min(min(is.x, is.y), min(is.z, is.w));
  vec4 part = 1.0 - smoothstep(0.0, 0.3, is - least);
  part /= dot(part, vec4(1.0));
  float light = (0.1 + 0.9 * sun) * open_;
  vec3 c = part.x * mix(shirt[0], shirt[1], light) + part.y * mix(dark, lit, light * 0.7) + part.z * mix(dark, lit, light);
  c = mix(c, room, edge * mix(0.28, 0.12, part.x) * open_);
  c = c * (1.0 - part.w) + part.w * mix(shade, white, clamp(0.25 * open_ + 0.9 * sun, 0.0, 1.0)) * mix(0.72, 1.0, open_);
  ink = vec4(c, 1.0) * cover * show;
}`;
const SHEET_V = `${HEAD}
layout(location=0) in vec3 at; layout(location=1) in vec3 way; layout(location=2) in vec2 uv;
uniform mat4 cam;
out vec3 n; out vec3 p; out vec2 q;
void main() { p = at; n = way; q = uv; gl_Position = cam * vec4(at, 1.0); }`;
// q.x runs from the grip to the clubhead, q.y is the time.
const SHEET_F = `${HEAD}
in vec3 n; in vec3 p; in vec2 q; out vec4 ink;
uniform vec3 eye; uniform float now; uniform vec3 dark; uniform vec3 pale; uniform vec3 hot; uniform float show; uniform vec2 turns;
void main() {
  if (q.y > now) discard;
  vec3 N = normalize(n); vec3 V = normalize(eye - p);
  float face = abs(dot(N, V));
  float down = smoothstep(turns.x, turns.x + 0.12, q.y) * (1.0 - smoothstep(turns.y, turns.y + 0.16, q.y));
  float out_ = smoothstep(0.0, 0.95, q.x);
  // one line for every sixtieth of a second
  float s = q.y * 60.0; float w = fwidth(s);
  float gap = abs(fract(s - 0.5) - 0.5);
  float line = (1.0 - smoothstep(0.0, 1.3 * w, gap)) * (1.0 - smoothstep(0.22, 0.6, w));
  float rim = 1.0 - smoothstep(0.0, 2.2 * fwidth(q.x), 1.0 - q.x);
  float fresh = exp(-(now - q.y) / 0.07);
  // light sliding over it, as over silk
  vec3 H = normalize(normalize(vec3(-0.55, 0.75, 0.5)) + V);
  float gloss = pow(abs(dot(N, H)), 26.0);
  float a = out_ * out_ * mix(0.12, 0.34, down) * mix(1.25, 0.8, face) + 0.2 * fresh * out_;
  a += line * out_ * mix(0.22, 0.6, down);
  a = max(a, rim * mix(0.5, 0.95, down));
  float strike = exp(-pow((q.y - turns.y) / 0.03, 2.0)) * smoothstep(0.45, 1.0, q.x);
  vec3 c = mix(pale, dark, clamp(down * 0.8 + line * 0.35 + rim * 0.4, 0.0, 1.0));
  c = mix(c, vec3(1.0), gloss * 0.6 * (1.0 - line));
  a = max(a, gloss * 0.4 * out_);
  c = mix(c, hot, strike); a = max(a, strike * 0.85);
  a = clamp(a, 0.0, 1.0) * show;
  ink = vec4(c * a, a);
}`;

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const mix3 = (a: number[], b: number[], k: number) => a.map((x, i) => x + (b[i] - x) * k);
const INK = rgb("#10231a"), LIT = rgb("#35594a"), GROUND = rgb("#e4ebe5"), PALE = rgb("#7f9d8c"), HOT = rgb("#ff4b1f");
const SHIRT = rgb("#1f4434"), SHIRT_LIT = rgb("#7fae95");
const WHITE = rgb("#ffffff"), SHADE = rgb("#8ba697");
const GHOST = rgb("#9db4a5"), GHOST_LIT = rgb("#bacbbf"), GHOST_WHITE = rgb("#d6e0d8");

export type Scene = { view: View; t: number; swept: number; /** how orange the room is */ flood: number; ghost: number };

/** Null when the browser can't. */
export function painter(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext("webgl2", { alpha: true, antialias: true, stencil: true, premultipliedAlpha: true });
  if (!gl) return null;
  const program = (v: string, f: string) => {
    const pr = gl.createProgram()!;
    for (const [kind, src] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]] as const) {
      const sh = gl.createShader(kind)!;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(sh) ?? "shader");
      gl.attachShader(pr, sh);
    }
    gl.linkProgram(pr);
    const where = new Map<string, WebGLUniformLocation | null>();
    const u = (name: string) => {
      if (!where.has(name)) where.set(name, gl.getUniformLocation(pr, name));
      return where.get(name)!;
    };
    return { pr, u };
  };
  const solid = program(SOLID_V, SOLID_F);
  const air = program(SHEET_V, SHEET_F);
  const flesh = program(BODY_V, BODY_F);

  const mesh = (sizes: number[]) => {
    const [vao, vb, ib] = [gl.createVertexArray(), gl.createBuffer(), gl.createBuffer()];
    let count = 0;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    const stride = sizes.reduce((a, b) => a + b, 0) * 4;
    sizes.reduce((off, n, i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride, off);
      return off + n * 4;
    }, 0);
    return {
      fill(s: Solid) {
        gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, vb);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(s.at), gl.DYNAMIC_DRAW);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(s.index), gl.DYNAMIC_DRAW);
        count = s.index.length;
      },
      draw() {
        gl.bindVertexArray(vao);
        gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
      },
    };
  };
  const [body, hull, ghost, ghostHull, club, ball, swept] = [0, 1, 2, 3, 4, 5].map(() => mesh([3, 3])).concat(mesh([3, 3, 2]));
  swept.fill(sheet());
  ghost.fill(bodySolid(0));
  ghostHull.fill(bodySolid(0, 8));
  const flat = (t: number) => {
    const { shapes, ...way } = bones(t);
    return { a: new Float32Array(shapes.flatMap((s) => [...s.a, s.ra])), b: new Float32Array(shapes.flatMap((s) => [...s.b, s.rb])), ...way };
  };
  const stood = flat(0);
  let shape = stood;
  let bodyAt = NaN;

  return (s: Scene): Matrix => {
    const { width, height } = canvas;
    const cam = camera(s.view, width / height);
    const { yaw, pitch, far, look } = s.view;
    const eye = [look[0] + Math.sin(yaw) * Math.cos(pitch) * far, look[1] + Math.sin(pitch) * far, look[2] + Math.cos(yaw) * Math.cos(pitch) * far];
    if (gl.isContextLost()) return cam;
    if (s.t !== bodyAt) {
      body.fill(bodySolid(s.t));
      hull.fill(bodySolid(s.t, 8));
      club.fill(clubSolid(s.t));
      shape = flat(s.t);
    }
    bodyAt = s.t;
    ball.fill(ballSolid(s.t - POSE.impact));
    const room = mix3(GROUND, HOT, s.flood);

    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.clearStencil(0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    const { u } = solid;
    gl.useProgram(solid.pr);
    gl.uniformMatrix4fv(u("cam"), false, cam);
    gl.uniform3fv(u("eye"), eye);
    gl.uniform3fv(u("rim"), room);
    const colour = (dark: number[], lit: number[], show: number) => {
      gl.uniform3fv(u("dark"), dark);
      gl.uniform3fv(u("lit"), lit);
      gl.uniform1f(u("show"), show);
    };

    // The shadow, each spot of ground darkened once however many limbs are over it.
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.STENCIL_TEST);
    gl.stencilFunc(gl.EQUAL, 0, 255);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR);
    gl.uniform1i(u("shadow"), 1);
    colour(INK, INK, 1);
    body.draw();
    club.draw();
    if (s.ghost > 0) ghost.draw();
    gl.disable(gl.STENCIL_TEST);
    gl.uniform1i(u("shadow"), 0);
    gl.enable(gl.DEPTH_TEST);

    // Its rough mesh says where the body might be, and only there is each dot worked out, once.
    const sculpt = (outer: typeof body, inner: typeof body, of: typeof shape, cloth: number[][], show: number) => {
      const f = flesh.u;
      gl.useProgram(flesh.pr);
      gl.uniformMatrix4fv(f("cam"), false, cam);
      gl.uniform3fv(f("eye"), eye);
      gl.uniform4fv(f("a[0]"), of.a);
      gl.uniform4fv(f("b[0]"), of.b);
      gl.uniform3fv(f("side"), of.side);
      gl.uniform3fv(f("up"), of.up);
      gl.uniform3fv(f("brow"), of.brow);
      gl.uniform3fv(f("hem"), of.hem);
      gl.uniform3fv(f("spine"), of.spine);
      gl.uniform3fv(f("shirt[0]"), [...cloth[4], ...cloth[5]]);
      gl.uniform3fv(f("room"), room);
      ["dark", "lit", "white", "shade"].forEach((name, i) => gl.uniform3fv(f(name), cloth[i]));
      gl.uniform1f(f("show"), show);
      gl.uniform1f(f("dot_"), (far * 0.4987) / height); // a dot, in centimetres
      gl.colorMask(false, false, false, false);
      outer.draw();
      gl.colorMask(true, true, true, true);
      gl.depthFunc(gl.EQUAL);
      outer.draw();
      gl.depthFunc(gl.LESS);
      // From here on the true outline is what hides things, not the roomy one.
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.colorMask(false, false, false, false);
      inner.draw();
      gl.colorMask(true, true, true, true);
    };
    if (s.ghost > 0) {
      sculpt(ghostHull, ghost, stood, [GHOST, GHOST_LIT, GHOST_WHITE, GHOST_LIT, GHOST, GHOST_WHITE], s.ghost);
      gl.clear(gl.DEPTH_BUFFER_BIT); // it is only a memory: the golfer stands in front of it
    }
    sculpt(hull, body, shape, [INK, LIT, WHITE, mix3(SHADE, [0.72, 0.2, 0.1], s.flood * 0.6), SHIRT, SHIRT_LIT], 1);
    gl.useProgram(solid.pr);
    colour(INK, LIT, 1);
    club.draw();
    colour(mix3(HOT, WHITE, s.flood), mix3(HOT, WHITE, s.flood), 1);
    if (s.ghost < 0.5) ball.draw();

    if (s.swept > 0) {
      gl.useProgram(air.pr);
      gl.depthMask(false);
      gl.uniformMatrix4fv(air.u("cam"), false, cam);
      gl.uniform3fv(air.u("eye"), eye);
      gl.uniform1f(air.u("now"), s.swept);
      gl.uniform1f(air.u("show"), 1 - s.ghost);
      gl.uniform2f(air.u("turns"), POSE.top, POSE.impact);
      gl.uniform3fv(air.u("dark"), INK);
      gl.uniform3fv(air.u("pale"), mix3(PALE, INK, s.flood * 0.6));
      gl.uniform3fv(air.u("hot"), mix3(HOT, [1, 1, 1], s.flood));
      swept.draw();
      gl.depthMask(true);
    }
    return cam;
  };
}
export { BALL };
