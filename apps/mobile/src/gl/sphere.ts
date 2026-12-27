import { buffer, Program, type GL } from "./program";

const VERTEX = `attribute vec2 p; varying vec2 at; void main(){ at = p; gl_Position = vec4(p, 0., 1.); }`;

/** For every pixel: the direction it looks in, turned into the camera's own frame, then read from the picture. */
const FRAGMENT = `
varying vec2 at;
uniform vec2 lens; uniform vec2 look; uniform mat3 camera; uniform float tall; uniform sampler2D picture;
const float PI = 3.14159265;
void main(){
  vec3 d = normalize(vec3(at * lens, 1.));
  float sp = sin(look.y), cp = cos(look.y), sy = sin(look.x), cy = cos(look.x);
  d = vec3(d.x, d.y * cp + d.z * sp, d.z * cp - d.y * sp);
  d = vec3(d.x * cy + d.z * sy, d.y, d.z * cy - d.x * sy);
  d = d * camera;
  vec2 uv = vec2(atan(d.x, d.z) / (2. * PI) + .5, .5 - asin(clamp(d.y, -1., 1.)) / PI);
  uv.y = (uv.y - .5) * tall + .5;
  gl_FragColor = uv.y < 0. || uv.y > 1. ? vec4(.02, .04, .08, 1.) : vec4(texture2D(picture, uv).rgb, 1.);
}`;

const RAD = Math.PI / 180;
const MIN_FOV = 20 * RAD;
const MAX_FOV = 95 * RAD;
const MAX_PITCH = 88 * RAD;
const limit = (v: number, low: number, high: number) => Math.max(low, Math.min(high, v));

/** Columns are the camera's right, up and forward axes, with forward being the picture's middle. */
export function cameraAxes(pitch: number, roll: number): number[] {
  const p = pitch * RAD;
  const r = roll * RAD;
  const up = [0, Math.cos(p), -Math.sin(p)];
  return [
    ...[Math.cos(r), -Math.sin(r) * up[1], -Math.sin(r) * up[2]],
    ...[Math.sin(r), Math.cos(r) * up[1], Math.cos(r) * up[2]],
    ...[0, Math.sin(p), Math.cos(p)],
  ];
}

/** Where the back of a phone points: compass direction and height above the horizon, in radians. The angles are those of its motion sensor. */
export function phoneLook({ alpha, beta, gamma }: { alpha: number; beta: number; gamma: number }) {
  const east = -Math.sin(gamma) * Math.cos(alpha) - Math.cos(gamma) * Math.sin(beta) * Math.sin(alpha);
  const north = -Math.sin(gamma) * Math.sin(alpha) + Math.cos(gamma) * Math.sin(beta) * Math.cos(alpha);
  const up = -Math.cos(gamma) * Math.cos(beta);
  return { yaw: Math.atan2(east, north), pitch: Math.asin(limit(up, -1, 1)) };
}
/** The same turn, the short way round */
const short = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

export interface PanoPicture {
  source: unknown;
  width: number;
  height: number;
}

/** Shows an equirectangular photo from the inside. Draws only when something changes. */
export class Sphere {
  private program: Program;
  private corners: WebGLBuffer;
  private texture: WebGLTexture;
  private size = { width: 1, height: 1 };
  private tall = 1;
  private axes = cameraAxes(0, 0);
  private yaw = 0;
  private pitch = 0;
  private fov = 75 * RAD;
  private heading = 0;
  private turn: { yaw: number; pitch: number; fov: number } | null = null;
  private speed = { yaw: 0, pitch: 0 };
  private phone: { yaw: number; from: number } | null = null;
  private frame = 0;
  private painted = false;
  private closed = false;

  constructor(
    private gl: GL,
    private options: { density: number; reducedMotion: boolean; onHeading(degrees: number): void },
  ) {
    this.program = new Program(gl, VERTEX, FRAGMENT);
    this.corners = buffer(gl, new Float32Array([-1, -1, 3, -1, -1, 3]));
    this.texture = gl.createTexture()!;
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.clearColor(0.016, 0.04, 0.1, 1);
  }

  /** How wide a picture may be */
  get widest() {
    return Math.min(4096, (this.gl.getParameter(this.gl.MAX_TEXTURE_SIZE) as number) || 4096);
  }

  resize(width: number, height: number) {
    this.size = { width: Math.max(1, width), height: Math.max(1, height) };
    this.render();
  }

  put({ source, width, height }: PanoPicture) {
    const { gl } = this;
    if (this.closed) return;
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source as TexImageSource);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    // Without smaller copies of the picture there is no seam behind the camera.
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    this.tall = width / (2 * height);
    this.render();
  }

  /** Turns to the picture that was put last. lookAt: a compass direction */
  place(p: { heading: number | null; pitch: number; roll: number }, lookAt: number | null) {
    this.heading = (p.heading ?? 0) * RAD;
    this.axes = cameraAxes(p.pitch, p.roll);
    // Walking along a street keeps the direction you were looking in.
    if (lookAt !== null) this.yaw = lookAt * RAD;
    else if (!this.painted || p.heading === null) this.yaw = this.heading;
    if (!this.painted) this.pitch = 0;
    if (this.phone) this.phone.yaw = this.yaw;
    this.painted = true;
    this.hold();
    this.render();
  }

  hold() {
    this.turn = null;
    this.speed = { yaw: 0, pitch: 0 };
  }

  drag(dx: number, dy: number) {
    this.turn = null;
    const scale = (this.fov * this.options.density) / this.size.height;
    if (this.phone) this.phone.yaw -= dx * scale;
    this.move(-dx * scale, this.phone ? 0 : dy * scale);
    this.render();
  }

  /** Points per second */
  fling(vx: number, vy: number) {
    if (this.options.reducedMotion || this.phone) return;
    const scale = (this.fov * this.options.density) / this.size.height / 60;
    this.speed = { yaw: -vx * scale, pitch: vy * scale };
    this.render();
  }

  pinch(scale: number) {
    this.turn = null;
    this.fov = limit(this.fov / limit(scale, 0.5, 2), MIN_FOV, MAX_FOV);
    this.render();
  }

  zoom(step: 1 | -1) {
    this.glide({ fov: this.fov * (step > 0 ? 0.7 : 1 / 0.7) });
  }

  faceNorth() {
    this.glide({ yaw: 0, pitch: 0 });
  }

  /** Follows the phone from where the view is now. null: stops following it */
  follow(look: { yaw: number; pitch: number } | null) {
    if (!look) {
      this.phone = null;
      return;
    }
    this.phone ??= { yaw: this.yaw, from: look.yaw };
    this.turn = null;
    this.speed = { yaw: 0, pitch: 0 };
    // Sensors tremble a little: go a part of the way each time.
    this.yaw += short(this.phone.yaw + look.yaw - this.phone.from - this.yaw) * 0.35;
    this.pitch = limit(this.pitch + (look.pitch - this.pitch) * 0.35, -MAX_PITCH, MAX_PITCH);
    this.render();
  }

  private glide(to: { yaw?: number; pitch?: number; fov?: number }) {
    this.speed = { yaw: 0, pitch: 0 };
    this.turn = {
      yaw: this.yaw + (to.yaw === undefined ? 0 : short(to.yaw - this.yaw)),
      pitch: limit(to.pitch ?? this.pitch, -MAX_PITCH, MAX_PITCH),
      fov: limit(to.fov ?? this.fov, MIN_FOV, MAX_FOV),
    };
    if (this.options.reducedMotion) {
      this.yaw = this.turn.yaw;
      this.pitch = this.turn.pitch;
      this.fov = this.turn.fov;
      this.turn = null;
    }
    this.render();
  }

  private move(yaw: number, pitch: number) {
    this.yaw += yaw;
    this.pitch = limit(this.pitch + pitch, -MAX_PITCH, MAX_PITCH);
  }

  private render() {
    if (!this.frame && !this.closed) this.frame = requestAnimationFrame(this.draw);
  }

  private draw = () => {
    this.frame = 0;
    if (this.closed || !this.painted) return;
    const { gl, program, turn } = this;
    const { width: w, height: h } = this.size;
    let more = false;
    if (turn) {
      for (const k of ["yaw", "pitch", "fov"] as const) this[k] += (turn[k] - this[k]) * 0.18;
      more = Math.abs(turn.yaw - this.yaw) + Math.abs(turn.pitch - this.pitch) + Math.abs(turn.fov - this.fov) > 0.002;
      if (!more) this.turn = null;
    } else if (Math.abs(this.speed.yaw) + Math.abs(this.speed.pitch) > 0.0004) {
      this.speed = { yaw: this.speed.yaw * 0.92, pitch: this.speed.pitch * 0.92 };
      this.move(this.speed.yaw, this.speed.pitch);
      more = true;
    }
    gl.viewport(0, 0, w, h);
    gl.clear(gl.COLOR_BUFFER_BIT);
    // Share the angle between both directions, or a phone would show a slot and a wide screen a fish eye.
    const lens = Math.tan(this.fov / 2) * (w < h ? Math.min(1.35, Math.sqrt(h / w)) : 1 / Math.max(1, w / h / 1.6));
    program.use();
    program.set("lens", [(lens * w) / h, lens]);
    program.set("look", [this.yaw - this.heading, this.pitch]);
    program.set("camera", this.axes);
    program.set("tall", this.tall);
    program.sampler("picture", 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.corners);
    program.read(2, ["p", 2, 0]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.endFrameEXP?.();
    this.options.onHeading((((this.yaw / RAD) % 360) + 360) % 360);
    if (more) this.render();
  };

  close() {
    this.closed = true;
    cancelAnimationFrame(this.frame);
  }
}
