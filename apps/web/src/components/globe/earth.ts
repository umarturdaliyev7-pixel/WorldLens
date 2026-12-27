import { geoEquirectangular, geoPath } from "d3-geo";
import { isLowPower } from "@/lib/device";
import type { CountryFeature } from "./borders";

const VERTEX = `#version 300 es
in vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }`;

/*
 * One quad, one analytic sphere: no mesh, so the limb is perfectly round at any size.
 * surface texture: R relief, G roughness (low over water), B clouds. mask texture: the selected country.
 */
const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 centre; uniform float radius; uniform vec2 view; uniform float drift;
uniform sampler2D day, surface, mask;
out vec4 color;
const float PI = 3.14159265;
const vec3 SUN = normalize(vec3(-.42, .48, .77));

void main(){
  vec2 q = (gl_FragCoord.xy - centre) / radius;
  float r2 = dot(q, q);
  if (r2 > 1.45) { color = vec4(0.); return; }
  float r = sqrt(r2);

  // Air glowing just outside the disc, brighter on the sunlit side.
  float side = .35 + .65 * smoothstep(-.7, .8, dot(q / max(r, .001), SUN.xy));
  float halo = exp(-max(r - 1., 0.) * 24.) * .55 * side;
  vec4 air = vec4(vec3(.36, .66, 1.) * halo, halo * .75);

  vec3 n = vec3(q, sqrt(max(0., 1. - r2)));
  float sl = sin(view.y), cl = cos(view.y);
  vec3 g = vec3(n.x, n.y * cl + n.z * sl, n.z * cl - n.y * sl);
  float lat = asin(clamp(g.y, -1., 1.)), lng = view.x + atan(g.x, g.z);
  vec2 uv = vec2(lng / (2. * PI) + .5, .5 - lat / PI);

  // The date line would otherwise jump a whole texture width and pick the blurriest mip level.
  vec2 dx = dFdx(uv), dy = dFdy(uv);
  dx.x -= round(dx.x); dy.x -= round(dy.x);

  vec3 ground = textureGrad(day, uv, dx, dy).rgb;
  vec4 s = textureGrad(surface, uv, dx, dy);
  float water = 1. - smoothstep(.3, .6, s.g);

  // Mountains: tilt the surface normal by the slope of the relief.
  float e = 1.3 / 2048.;
  float east = textureGrad(surface, uv + vec2(e, 0.), dx, dy).r - textureGrad(surface, uv - vec2(e, 0.), dx, dy).r;
  float north = textureGrad(surface, uv - vec2(0., e), dx, dy).r - textureGrad(surface, uv + vec2(0., e), dx, dy).r;
  vec3 gE = normalize(vec3(g.z, 0., -g.x) + vec3(1e-5)), gN = cross(g, gE);
  vec3 bent = normalize(g - (gE * east + gN * north) * 3.2 * (1. - water));
  vec3 m = vec3(bent.x, bent.y * cl - bent.z * sl, bent.y * sl + bent.z * cl);

  float sun = dot(n, SUN);
  float light = smoothstep(-.4, .7, sun);
  float relief = clamp(1. + (dot(m, SUN) - sun) * 1.7, .35, 1.8);

  ground = pow(ground, vec3(.86)) * 1.12;
  ground = mix(ground, mix(vec3(dot(ground, vec3(.3, .59, .11))), ground, 1.18), 1. - water);
  ground *= relief;
  float glint = pow(max(dot(reflect(-SUN, n), vec3(0., 0., 1.)), 0.), 26.) * water;
  ground += vec3(.55, .68, .8) * glint * .32;

  vec4 picked = textureGrad(mask, uv, dx, dy);
  ground = mix(ground, vec3(1., .76, .4), picked.r * .38);

  vec2 cuv = uv + vec2(drift, 0.);
  float cloud = smoothstep(.16, .85, textureGrad(surface, cuv, dx, dy).b);
  float shade = smoothstep(.16, .85, textureGrad(surface, cuv + vec2(.0016, -.0012), dx, dy).b);
  ground *= 1. - .42 * shade * (1. - cloud);
  vec3 lit = mix(ground, vec3(.97, .985, 1.), cloud * .9);

  lit *= mix(.13, 1.06, light);
  lit = mix(lit, vec3(1., .8, .47) * 1.05, picked.g * .95);

  float rim = pow(1. - n.z, 3.2);
  lit = mix(lit, vec3(.34, .62, 1.) * (.25 + .85 * light), rim * .62);

  float disc = 1. - smoothstep(1. - 1.2 / radius, 1. + .4 / radius, r);
  color = mix(air, vec4(lit, 1.), disc);
}`;

export interface EarthOptions {
  reducedMotion: boolean;
  onReady(): void;
  onFail(): void;
  onPick(at: { lat: number; lng: number }): void;
}

const RAD = Math.PI / 180;
const MAX_LAT = 80 * RAD;
const TURN = 0.05; // radians per second when idle

/** Pixels at each edge that something else covers; the globe moves and shrinks to stay clear of them. */
export interface Inset {
  top: number;
  right: number;
  bottom: number;
}
const NO_INSET: Inset = { top: 0, right: 0, bottom: 0 };

/** The home page globe: about 5 KB of code plus NASA imagery, instead of the full map engine. */
export class Earth {
  private gl: WebGL2RenderingContext;
  private uniforms: Record<string, WebGLUniformLocation | null> = {};
  private mask: { texture: WebGLTexture; canvas: HTMLCanvasElement } | null = null;
  private lowPower = isLowPower();
  private lng = 100 * RAD;
  private lat = 24 * RAD;
  private zoom = 1;
  private zoomTo = 1;
  private inset = { ...NO_INSET };
  private insetTo = NO_INSET;
  private spin = 0;
  private idle: boolean;
  private target: { lat: number; lng: number } | null = null;
  private frame = 0;
  private last = 0;
  private visible = true;
  private ready = false;
  private disposers: (() => void)[] = [];

  constructor(
    private canvas: HTMLCanvasElement,
    private options: EarthOptions,
  ) {
    const gl = canvas.getContext("webgl2", { alpha: true, antialias: false, premultipliedAlpha: true });
    if (!gl) throw new Error("WebGL2 is not available");
    this.gl = gl;
    this.idle = !options.reducedMotion;
    this.compile();
    void this.loadTextures();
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
    const at = gl.getAttribLocation(program, "p");
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    for (const name of ["centre", "radius", "view", "drift", "day", "surface", "mask"]) this.uniforms[name] = gl.getUniformLocation(program, name);
  }

  private texture(unit: number, name: string, source: TexImageSource | null): WebGLTexture {
    const { gl } = this;
    const texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    if (source) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const sharper = gl.getExtension("EXT_texture_filter_anisotropic");
    if (sharper) gl.texParameterf(gl.TEXTURE_2D, sharper.TEXTURE_MAX_ANISOTROPY_EXT, this.lowPower ? 2 : 8);
    gl.uniform1i(this.uniforms[name], unit);
    return texture;
  }

  private async loadTextures() {
    const small = this.lowPower || innerWidth < 768 || this.gl.getParameter(this.gl.MAX_TEXTURE_SIZE) < 4096;
    const load = async (src: string) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      return img;
    };
    this.texture(1, "surface", null);
    this.texture(2, "mask", null);
    try {
      const day = await load(`/hero/day-${small ? 2048 : 4096}.webp`);
      if (this.gl.isContextLost()) return;
      this.texture(0, "day", day);
      const surface = await load(`/hero/surface-${small ? 1024 : 2048}.jpg`).catch(() => null); // without it: no clouds, still the Earth
      if (this.gl.isContextLost()) return;
      if (surface) this.texture(1, "surface", surface);
      this.ready = true;
      this.wake();
      this.options.onReady();
    } catch {
      this.options.onFail();
    }
  }

  /** Paints the country into an equirectangular texture that the shader lays over the ground. */
  select(feature: CountryFeature | null) {
    const { gl } = this;
    if (!this.mask) {
      if (!feature) return;
      const canvas = document.createElement("canvas");
      canvas.width = 2048;
      canvas.height = 1024;
      this.mask = { canvas, texture: this.texture(2, "mask", canvas) };
    }
    const ctx = this.mask.canvas.getContext("2d")!;
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, 2048, 1024);
    if (feature) {
      const draw = geoPath(geoEquirectangular().scale(2048 / (2 * Math.PI)).translate([1024, 512]).precision(0.1), ctx);
      ctx.beginPath();
      draw(feature);
      ctx.globalCompositeOperation = "lighter"; // red = area, green = outline
      ctx.fillStyle = "#f00";
      ctx.fill();
      ctx.strokeStyle = "#0f0";
      ctx.lineWidth = 2.4;
      ctx.stroke();
    }
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.mask.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.mask.canvas);
    gl.generateMipmap(gl.TEXTURE_2D);
    this.wake();
  }

  /** Turns the shortest way round until the point faces the viewer. */
  lookAt(lat: number, lng: number) {
    this.idle = false;
    this.spin = 0;
    const turn = Math.PI * 2;
    const delta = ((((lng * RAD - this.lng) % turn) + turn * 1.5) % turn) - Math.PI;
    this.target = { lat: Math.max(-MAX_LAT, Math.min(MAX_LAT, lat * RAD)), lng: this.lng + delta };
    if (this.options.reducedMotion) {
      this.lat = this.target.lat;
      this.lng = this.target.lng;
      this.target = null;
    }
    this.wake();
  }

  zoomBy(factor: number) {
    this.zoomTo = Math.max(1, Math.min(3, this.zoomTo * factor));
    if (this.options.reducedMotion) this.zoom = this.zoomTo;
    this.wake();
  }

  setInset(inset: Inset | null) {
    this.insetTo = inset ?? NO_INSET;
    if (this.options.reducedMotion) this.inset = { ...this.insetTo };
    this.wake();
  }

  home() {
    this.zoomTo = 1;
    this.lookAt(24, 100);
    this.idle = !this.options.reducedMotion;
  }

  /** Disc centre and radius in CSS pixels, origin top left. */
  private disc() {
    const { top, right, bottom } = this.inset;
    const w = this.canvas.clientWidth - right;
    const h = this.canvas.clientHeight - top - bottom;
    return { x: w / 2, y: top + h * 0.56, r: Math.min(h * 0.4, w * 0.47) * this.zoom };
  }

  private pick(px: number, py: number) {
    const { x, y, r } = this.disc();
    const qx = (px - x) / r;
    const qy = (y - py) / r;
    const z2 = 1 - qx * qx - qy * qy;
    if (z2 <= 0) return null;
    const z = Math.sqrt(z2);
    const [sl, cl] = [Math.sin(this.lat), Math.cos(this.lat)];
    const lat = Math.asin(qy * cl + z * sl) / RAD;
    const lng = (this.lng + Math.atan2(qx, z * cl - qy * sl)) / RAD;
    return { lat, lng: ((((lng + 180) % 360) + 360) % 360) - 180 };
  }

  private bindInput() {
    const { canvas } = this;
    const on = <K extends keyof HTMLElementEventMap>(type: K, fn: (e: HTMLElementEventMap[K]) => void) => {
      canvas.addEventListener(type, fn);
      this.disposers.push(() => canvas.removeEventListener(type, fn));
    };
    let drag: { id: number; x: number; y: number; moved: number; time: number } | null = null;
    on("pointerdown", (e) => {
      const box = canvas.getBoundingClientRect();
      if (!e.isPrimary || !this.pick(e.clientX - box.left, e.clientY - box.top)) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0, time: e.timeStamp };
      canvas.setPointerCapture(e.pointerId);
      this.idle = false;
      this.target = null;
      this.spin = 0;
    });
    on("pointermove", (e) => {
      const box = canvas.getBoundingClientRect();
      if (!drag) {
        canvas.style.cursor = this.pick(e.clientX - box.left, e.clientY - box.top) ? "grab" : "";
        return;
      }
      if (e.pointerId !== drag.id) return;
      const { r } = this.disc();
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      drag.moved += Math.hypot(dx, dy);
      if (drag.moved > 5) {
        canvas.style.cursor = "grabbing";
        this.lng -= dx / r;
        this.lat = Math.max(-MAX_LAT, Math.min(MAX_LAT, this.lat + dy / r));
        this.spin = this.options.reducedMotion ? 0 : (-dx / r / Math.max(8, e.timeStamp - drag.time)) * 1000;
        this.wake();
      }
      drag = { ...drag, x: e.clientX, y: e.clientY, time: e.timeStamp };
    });
    on("pointerup", (e) => {
      if (!drag) return;
      if (drag.moved <= 5) {
        const box = canvas.getBoundingClientRect();
        const at = this.pick(e.clientX - box.left, e.clientY - box.top);
        if (at) this.options.onPick(at);
      }
      if (e.timeStamp - drag.time > 80) this.spin = 0; // held still before letting go
      drag = null;
      canvas.style.cursor = "grab";
      this.wake();
    });
    on("pointercancel", () => {
      drag = null;
    });
    on("keydown", (e) => {
      const step = { ArrowLeft: [-0.2, 0], ArrowRight: [0.2, 0], ArrowUp: [0, 0.15], ArrowDown: [0, -0.15] }[e.key];
      if (step) {
        e.preventDefault();
        this.lookAt((this.lat + step[1]) / RAD, (this.lng + step[0]) / RAD);
      } else if (e.key === "Enter") {
        const { x, y } = this.disc();
        const at = this.pick(x, y);
        if (at) this.options.onPick(at);
      } else if (e.key === "+" || e.key === "=") this.zoomBy(1.4);
      else if (e.key === "-") this.zoomBy(1 / 1.4);
    });
    canvas.addEventListener("webglcontextlost", this.options.onFail);
    this.disposers.push(() => canvas.removeEventListener("webglcontextlost", this.options.onFail));

    const resize = new ResizeObserver(() => {
      const scale = this.lowPower ? 1 : Math.min(devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.round(canvas.clientWidth * scale));
      canvas.height = Math.max(1, Math.round(canvas.clientHeight * scale));
      if (this.ready) this.draw(); // resizing clears the canvas, so repaint in the same frame
    });
    resize.observe(canvas);
    const seen = new IntersectionObserver(([entry]) => {
      this.visible = entry.isIntersecting;
      this.wake();
    });
    seen.observe(canvas);
    this.disposers.push(
      () => resize.disconnect(),
      () => seen.disconnect(),
    );
  }

  private wake() {
    if (!this.frame && this.visible && this.ready) {
      this.last = performance.now();
      this.frame = requestAnimationFrame(this.tick);
    }
  }

  /** Runs only while something moves. */
  private tick = (now: number) => {
    this.frame = requestAnimationFrame(this.tick);
    if (this.lowPower && now - this.last < 30) return;
    const dt = Math.min((now - this.last) / 1000, 0.1);
    this.last = now;
    if (this.target) {
      const k = 1 - Math.exp(-dt * 5);
      this.lat += (this.target.lat - this.lat) * k;
      this.lng += (this.target.lng - this.lng) * k;
      if (Math.hypot(this.target.lat - this.lat, this.target.lng - this.lng) < 5e-4) this.target = null;
    } else if (this.idle) this.lng -= TURN * dt;
    else if (this.spin) {
      this.lng += this.spin * dt;
      this.spin *= Math.exp(-dt * 2.6);
      if (Math.abs(this.spin) < 0.01) this.spin = 0;
    }
    this.zoom += (this.zoomTo - this.zoom) * (1 - Math.exp(-dt * 7));
    if (Math.abs(this.zoomTo - this.zoom) < 1e-3) this.zoom = this.zoomTo;
    let sliding = false;
    for (const side of ["top", "right", "bottom"] as const) {
      const gap = this.insetTo[side] - this.inset[side];
      this.inset[side] = Math.abs(gap) < 0.5 ? this.insetTo[side] : this.inset[side] + gap * (1 - Math.exp(-dt * 7));
      sliding ||= this.inset[side] !== this.insetTo[side];
    }
    this.draw();
    if (!this.visible || !(this.idle || this.target || this.spin || sliding || this.zoom !== this.zoomTo)) {
      cancelAnimationFrame(this.frame);
      this.frame = 0;
    }
  };

  private draw() {
    const { gl, canvas, uniforms: u } = this;
    const scale = canvas.width / Math.max(1, canvas.clientWidth);
    const { x, y, r } = this.disc();
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(u.centre, x * scale, canvas.height - y * scale);
    gl.uniform1f(u.radius, r * scale);
    gl.uniform2f(u.view, this.lng, this.lat);
    gl.uniform1f(u.drift, this.options.reducedMotion ? 0 : performance.now() * 4e-7);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  destroy() {
    cancelAnimationFrame(this.frame);
    this.visible = false;
    this.disposers.forEach((d) => d());
  }
}
