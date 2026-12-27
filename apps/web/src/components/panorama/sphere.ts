import { isLowPower } from "@/lib/device";
import type { Panorama, PanoramaView, ViewEvents } from "@/lib/panorama/types";

const VERTEX = `#version 300 es
in vec2 p; out vec2 at; void main(){ at = p; gl_Position = vec4(p, 0., 1.); }`;

/** For every pixel: the direction it looks in, turned into the camera's own frame, then read from the picture. */
const FRAGMENT = `#version 300 es
precision highp float;
in vec2 at; out vec4 color;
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
  vec2 dx = dFdx(uv), dy = dFdy(uv);
  dx.x -= round(dx.x); dy.x -= round(dy.x); // no seam behind the camera
  color = uv.y < 0. || uv.y > 1. ? vec4(.02, .04, .08, 1.) : vec4(textureGrad(picture, uv, dx, dy).rgb, 1.);
}`;

const RAD = Math.PI / 180;
const MIN_FOV = 20 * RAD;
const MAX_FOV = 95 * RAD;
const MAX_PITCH = 88 * RAD;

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

const loadImage = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = "anonymous"; // WebGL may only read pictures whose server allows it
    image.decoding = "async";
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Picture did not load: ${src}`));
    image.src = src;
  });

/** Shows an equirectangular photo from the inside. Draws only when something changes. */
export class SphereView implements PanoramaView {
  private canvas = document.createElement("canvas");
  private gl: WebGL2RenderingContext;
  private uniform: Record<string, WebGLUniformLocation | null> = {};
  private lowPower = isLowPower();
  private yaw = 0;
  private pitch = 0;
  private fov = 75 * RAD;
  private heading = 0;
  private turn: { yaw: number; pitch: number; fov: number } | null = null;
  private speed = { yaw: 0, pitch: 0 };
  private frame = 0;
  private job = 0;
  private painted = false;
  private disposers: (() => void)[] = [];

  constructor(
    private container: HTMLElement,
    private events: ViewEvents,
    private options: { label: string; reducedMotion: boolean },
  ) {
    const { canvas } = this;
    canvas.className = "size-full cursor-grab touch-none outline-offset-[-3px] active:cursor-grabbing";
    canvas.tabIndex = 0;
    canvas.setAttribute("role", "application");
    canvas.setAttribute("aria-label", options.label);
    const gl = canvas.getContext("webgl2", { antialias: false, alpha: false });
    if (!gl) throw new Error("WebGL2 is not available");
    this.gl = gl;
    this.compile();
    container.append(canvas);
    this.bindInput();
  }

  private compile() {
    const { gl } = this;
    const program = gl.createProgram();
    for (const [type, source] of [
      [gl.VERTEX_SHADER, VERTEX],
      [gl.FRAGMENT_SHADER, FRAGMENT],
    ] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? "shader");
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const p = gl.getAttribLocation(program, "p");
    gl.enableVertexAttribArray(p);
    gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
    for (const name of ["lens", "look", "camera", "tall"]) this.uniform[name] = gl.getUniformLocation(program, name);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    const sharper = gl.getExtension("EXT_texture_filter_anisotropic");
    if (sharper && !this.lowPower) gl.texParameteri(gl.TEXTURE_2D, sharper.TEXTURE_MAX_ANISOTROPY_EXT, 4);
  }

  /** The small picture appears at once, the full one replaces it when it has arrived. */
  async show(p: Panorama, lookAt: number | null) {
    const job = ++this.job;
    const put = async (src: string) => {
      const image = await loadImage(src);
      const source = await this.fit(image);
      if (job !== this.job) return;
      this.upload(source, image.naturalWidth / (2 * image.naturalHeight));
    };
    const small = p.images[0];
    const full = p.images[p.images.length - 1];
    let rest: string | null = small === full ? null : full;
    try {
      await put(small);
    } catch (e) {
      if (!rest) throw e;
      await put(rest);
      rest = null;
    }
    if (job !== this.job) return;
    this.place(p, lookAt);
    if (rest) put(rest).catch(() => {}); // the small picture simply stays
  }

  private place(p: Panorama, lookAt: number | null) {
    const { gl } = this;
    this.heading = (p.heading ?? 0) * RAD;
    gl.uniformMatrix3fv(this.uniform.camera, false, cameraAxes(p.pitch, p.roll));
    // Walking along a street keeps the direction you were looking in.
    if (lookAt !== null) this.yaw = lookAt * RAD;
    else if (!this.painted || p.heading === null) this.yaw = this.heading;
    if (!this.painted) this.pitch = 0;
    this.painted = true;
    this.turn = null;
    this.speed = { yaw: 0, pitch: 0 };
    this.render();
  }

  private async fit(image: HTMLImageElement): Promise<TexImageSource> {
    const limit = Math.min(this.gl.getParameter(this.gl.MAX_TEXTURE_SIZE) as number, this.lowPower ? 4096 : 8192);
    if (image.naturalWidth <= limit) return image;
    return createImageBitmap(image, { resizeWidth: limit, resizeHeight: Math.round((image.naturalHeight * limit) / image.naturalWidth), resizeQuality: "high" });
  }

  private upload(source: TexImageSource, tall: number) {
    const { gl } = this;
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, gl.RGB, gl.UNSIGNED_BYTE, source);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.uniform1f(this.uniform.tall, tall);
    if ("close" in source) (source as ImageBitmap).close();
    this.render();
  }

  zoom(step: 1 | -1) {
    this.glide({ fov: this.fov * (step > 0 ? 0.7 : 1 / 0.7) });
  }

  faceNorth() {
    this.glide({ yaw: 0, pitch: 0 });
  }

  /** Turns the short way round. */
  private glide(to: { yaw?: number; pitch?: number; fov?: number }) {
    const short = to.yaw === undefined ? 0 : Math.atan2(Math.sin(to.yaw - this.yaw), Math.cos(to.yaw - this.yaw));
    this.speed = { yaw: 0, pitch: 0 };
    this.turn = {
      yaw: this.yaw + short,
      pitch: Math.max(-MAX_PITCH, Math.min(MAX_PITCH, to.pitch ?? this.pitch)),
      fov: Math.max(MIN_FOV, Math.min(MAX_FOV, to.fov ?? this.fov)),
    };
    if (this.options.reducedMotion) {
      Object.assign(this, { yaw: this.turn.yaw, pitch: this.turn.pitch, fov: this.turn.fov });
      this.turn = null;
    }
    this.render();
  }

  private bindInput() {
    const { canvas } = this;
    const on = <K extends keyof HTMLElementEventMap>(type: K, run: (e: HTMLElementEventMap[K]) => void, options?: AddEventListenerOptions) => {
      canvas.addEventListener(type, run, options);
      this.disposers.push(() => canvas.removeEventListener(type, run, options));
    };
    const fingers = new Map<number, { x: number; y: number }>();
    const spread = () => {
      const [a, b] = [...fingers.values()];
      return Math.hypot(a.x - b.x, a.y - b.y);
    };
    on("pointerdown", (e) => {
      canvas.setPointerCapture(e.pointerId);
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.turn = null;
      this.speed = { yaw: 0, pitch: 0 };
    });
    on("pointermove", (e) => {
      const last = fingers.get(e.pointerId);
      if (!last) return;
      const before = fingers.size === 2 ? spread() : 0;
      const [dx, dy] = [e.clientX - last.x, e.clientY - last.y];
      last.x = e.clientX;
      last.y = e.clientY;
      if (fingers.size === 2) {
        this.fov = Math.max(MIN_FOV, Math.min(MAX_FOV, (this.fov * before) / Math.max(1, spread())));
      } else {
        const scale = this.fov / canvas.clientHeight;
        this.speed = { yaw: -dx * scale, pitch: dy * scale };
        this.move(this.speed.yaw, this.speed.pitch);
      }
      this.render();
    });
    const lift = (e: PointerEvent) => {
      fingers.delete(e.pointerId);
      if (this.options.reducedMotion || fingers.size) this.speed = { yaw: 0, pitch: 0 };
      this.render();
    };
    on("pointerup", lift);
    on("pointercancel", lift);
    on(
      "wheel",
      (e) => {
        e.preventDefault();
        this.turn = null;
        this.fov = Math.max(MIN_FOV, Math.min(MAX_FOV, this.fov * Math.exp(e.deltaY * 0.001)));
        this.render();
      },
      { passive: false },
    );
    on("keydown", (e) => {
      const by = this.fov / 6;
      const from = this.turn ?? { yaw: this.yaw, pitch: this.pitch };
      const keys: Record<string, () => void> = {
        ArrowLeft: () => this.glide({ yaw: from.yaw - by }),
        ArrowRight: () => this.glide({ yaw: from.yaw + by }),
        ArrowUp: () => this.glide({ pitch: from.pitch + by }),
        ArrowDown: () => this.glide({ pitch: from.pitch - by }),
        "+": () => this.zoom(1),
        "=": () => this.zoom(1),
        "-": () => this.zoom(-1),
      };
      if (!keys[e.key]) return;
      e.preventDefault();
      keys[e.key]();
    });
    const observer = new ResizeObserver(() => this.render());
    observer.observe(this.container);
    this.disposers.push(() => observer.disconnect());
  }

  private move(yaw: number, pitch: number) {
    this.yaw += yaw;
    this.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, this.pitch + pitch));
  }

  private render() {
    if (!this.frame) this.frame = requestAnimationFrame(this.draw);
  }

  private draw = () => {
    this.frame = 0;
    const { gl, canvas, turn } = this;
    if (!this.painted) return;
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
    const ratio = Math.min(devicePixelRatio || 1, this.lowPower ? 1 : 2);
    const w = Math.max(1, Math.round(canvas.clientWidth * ratio));
    const h = Math.max(1, Math.round(canvas.clientHeight * ratio));
    if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
    gl.viewport(0, 0, w, h);
    // Share the angle between both directions, or a phone would show a slot and a wide screen a fish eye.
    const lens = Math.tan(this.fov / 2) * (w < h ? Math.min(1.35, Math.sqrt(h / w)) : 1 / Math.max(1, w / h / 1.6));
    gl.uniform2f(this.uniform.lens, (lens * w) / h, lens);
    gl.uniform2f(this.uniform.look, this.yaw - this.heading, this.pitch);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.events.onHeading((((this.yaw / RAD) % 360) + 360) % 360);
    if (more) this.render();
  };

  destroy() {
    this.job++;
    cancelAnimationFrame(this.frame);
    this.disposers.forEach((d) => d());
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
    this.canvas.remove();
  }
}
