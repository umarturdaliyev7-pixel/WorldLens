import { Strips } from "./lines";
import { clamp, EARTH, HOME_HEIGHT, onBall, project, RAD, sunAt, unproject, viewOf, wrap, type Camera, type Vec, type View } from "./math";
import type { LoadPicture } from "./picture";
import { buffer, Program, type GL } from "./program";
import { DOT, GROUND, LINE, SKY, STARS } from "./shaders";
import { Textures } from "./textures";
import { netOf, netPoints, parentOf, tileKey, visibleTiles, windowIn, type Tile } from "./tiles";

export type MapLayer = "satellite" | "daynight" | "night";

/** An extra picture of the Earth on top of the chosen layer. Solid ones cover the map, the others let it show through. */
export interface Overlay {
  url: string;
  maxLevel: number;
  solid: boolean;
}

export interface Mark {
  id: string;
  lat: number;
  lng: number;
}

export interface GlobeOptions {
  layer: MapLayer;
  reducedMotion: boolean;
  /** Pixels of the drawing for one point of the layout */
  density: number;
  load: LoadPicture;
  /** false until the first pictures are there; "offline" when none could be loaded */
  onState(state: "ready" | "offline"): void;
  onMove(): void;
  /** The camera stands still: time to write the names. */
  onRest(): void;
}

const gibs = (id: string) => `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/${id}/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpg`;
const DAY = gibs("BlueMarble_ShadedRelief_Bathymetry");
const NIGHT = gibs("VIIRS_CityLights_2012");
const DETAIL = "https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg";
const DEEPEST = 14;
/** The smooth picture ends at this level. */
const DAY_DEEPEST = 8;
/** Between these heights the sharper picture takes over, everywhere at once: tile by tile, its other colors would show as squares. */
const DETAIL_BELOW = 0.7;
const DETAIL_ONLY = 0.3;
/** The picture of the city lights is coarse. Between these heights the ground itself, darkened, replaces it. */
const LIGHTS_ABOVE = 0.12;
const NO_LIGHTS = 0.03;
/** The whole Earth in 16 pieces, always there under the sharper ones */
const BASE = 2;

const LOWEST = 1500 / EARTH;
const HIGHEST = 6;
const MOST_LAT = 86 * RAD;
/** Places shown from space. The others appear on the way down. */
const FAMOUS = 60;
const NEARBY = 7e6 / EARTH;

const urlOf = (template: string, t: Tile) => template.replace("{z}", String(t.z)).replace("{y}", String(t.y)).replace("{x}", String(t.x));
const dayUrl = (t: Tile) => urlOf(DAY, t);
const detailUrl = (t: Tile) => urlOf(DETAIL, t);
const upTo = (t: Tile, level: number): Tile => {
  let up = t;
  while (up.z > level) up = parentOf(up);
  return up;
};
const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const color = (hex: string, a = 1): [number, number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).concat(a) as [number, number, number, number];

interface Net {
  corners: WebGLBuffer;
  middle: Vec;
  steps: number;
  rows: number;
  used: number;
}

/** Longitudes as they are, latitude and height in between: the way of a flight */
interface Flight {
  from: Camera;
  to: Camera;
  /** How much higher the middle of the way is */
  climb: number;
  start: number;
  time: number;
}

/**
 * The Earth, drawn with WebGL alone: map tiles on a ball, borders, places, the night side and the air.
 * It knows nothing about React. Angles are in radians inside, in degrees outside.
 */
export class Globe {
  private camera: Camera = { lat: 22 * RAD, lng: 30 * RAD, height: HOME_HEIGHT };
  private lift = 0;
  private liftTo = 0;
  private size = { width: 1, height: 1 };
  private view!: View;
  private flight: Flight | null = null;
  /** Radians and shares of the height per second */
  private speed = { x: 0, y: 0 };
  private moving = false;
  private frame = 0;
  private last = 0;
  private closed = false;
  private state: "ready" | "offline" | null = null;

  private programs: Record<"sky" | "stars" | "ground" | "line" | "dot", Program>;
  private textures: Textures;
  private nets = new Map<string, Net>();
  private orders = new Map<string, { buffer: WebGLBuffer; count: number }>();
  private screen: WebGLBuffer;
  private stars: { buffer: WebGLBuffer; count: number };
  private borders: Strips;
  private outline: Strips;
  private marks: Mark[] = [];
  private markPoints: Vec[] = [];
  private markBuffer: WebGLBuffer | null = null;
  private pin: { buffer: WebGLBuffer; at: Vec } | null = null;
  private overlay: Overlay | null = null;
  private turn = 0;
  private clock: ReturnType<typeof setInterval>;
  private late: ReturnType<typeof setTimeout>;

  constructor(
    private gl: GL,
    private options: GlobeOptions,
  ) {
    const program = (source: readonly [string, string]) => new Program(gl, source[0], source[1]);
    this.programs = { sky: program(SKY), stars: program(STARS), ground: program(GROUND), line: program(LINE), dot: program(DOT) };
    this.textures = new Textures(gl, options.load, () => this.render());
    this.screen = buffer(gl, new Float32Array([-1, -1, 3, -1, -1, 3]));
    this.stars = starField(gl, 420);
    this.borders = new Strips(gl);
    this.outline = new Strips(gl);
    gl.disable(gl.DEPTH_TEST);
    gl.cullFace(gl.BACK);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.clock = setInterval(() => this.render(), 60000); // moves the line between day and night
    this.late = setTimeout(() => this.tell(), 9000); // a slow connection must not hide the map forever
    this.home(false);
  }

  // ---------- What the screen asks for ----------

  resize(width: number, height: number) {
    this.size = { width: Math.max(1, width), height: Math.max(1, height) };
    this.gl.viewport(0, 0, this.size.width, this.size.height);
    this.render();
  }

  /** Moves the middle of the picture up, away from a panel at the bottom. In points of the layout. */
  setLift(points: number) {
    this.liftTo = points * this.options.density;
    if (this.options.reducedMotion) this.lift = this.liftTo;
    this.render();
  }

  setLayer(layer: MapLayer) {
    this.options.layer = layer;
    this.render();
  }

  setOverlay(overlay: Overlay | null) {
    this.overlay = overlay;
    this.render();
  }

  setBorders(lines: readonly (readonly number[])[][]) {
    this.borders.set(lines);
    this.render();
  }

  /** The country that is chosen, as its rings */
  setOutline(rings: readonly (readonly number[])[][]) {
    this.outline.set(rings);
    this.render();
  }

  /** The best known first */
  setMarks(marks: Mark[]) {
    const { gl } = this;
    this.marks = marks;
    this.markPoints = marks.map((m) => onBall(m.lat * RAD, m.lng * RAD));
    if (this.markBuffer) gl.deleteBuffer(this.markBuffer);
    this.markBuffer = marks.length ? buffer(gl, new Float32Array(this.markPoints.flat())) : null;
    this.render();
  }

  setPin(at: { lat: number; lng: number } | null) {
    const { gl } = this;
    if (this.pin) gl.deleteBuffer(this.pin.buffer);
    this.pin = null;
    if (at) {
      const p = onBall(at.lat * RAD, at.lng * RAD);
      this.pin = { at: p, buffer: buffer(gl, new Float32Array(p)) };
    }
    this.render();
  }

  // ---------- Moving ----------

  /** Metres above the ground */
  get height() {
    return this.camera.height * EARTH;
  }

  get centre() {
    return { lat: this.camera.lat / RAD, lng: wrap(this.camera.lng) / RAD };
  }

  flyTo(lat: number, lng: number, metres: number, seconds = 1.1) {
    this.glide({ lat: lat * RAD, lng: lng * RAD, height: metres / EARTH }, seconds);
  }

  /** The whole Earth. By day and night it starts where the two meet. */
  home(animated = true) {
    const sun = sunAt(new Date());
    const lng = this.options.layer === "daynight" ? Math.atan2(sun[1], sun[0]) + 62 * RAD : 30 * RAD;
    this.glide({ lat: 22 * RAD, lng, height: HOME_HEIGHT }, animated ? 1.4 : 0);
  }

  zoom(factor: number, x = this.size.width / 2 / this.options.density, y = this.middleY / this.options.density) {
    const to = this.zoomed(factor, x, y, this.flight?.to ?? this.camera);
    this.glide(to, 0.35);
  }

  private get middleY() {
    return this.size.height / 2 - this.lift;
  }

  /** Where the camera goes when the ground under a finger stays where it is */
  private zoomed(factor: number, x: number, y: number, from: Camera): Camera {
    const height = clamp(from.height * factor, LOWEST, HIGHEST);
    const [px, py] = [x * this.options.density, y * this.options.density];
    const look = (c: Camera) => unproject(viewOf(c, this.size.width, this.size.height, this.lift), px, py);
    const before = look(from);
    const after = look({ ...from, height });
    // From far away the ball only grows in the middle: following the finger would make it roll.
    const follow = clamp((2.2 - height) / 1.2, 0, 1);
    if (!before || !after) return { ...from, height };
    return { lat: clamp(from.lat + (before.lat - after.lat) * follow, -MOST_LAT, MOST_LAT), lng: from.lng + clamp(wrap(before.lng - after.lng), -0.5, 0.5) * follow, height };
  }

  private glide(to: Camera, seconds: number) {
    const from = { ...this.camera };
    this.speed = { x: 0, y: 0 };
    if (!seconds || this.options.reducedMotion) {
      this.camera = to;
      this.flight = null;
    } else {
      const [a, b] = [onBall(from.lat, from.lng), onBall(to.lat, to.lng)];
      const way = Math.acos(clamp(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], -1, 1));
      // Far flights climb first, so that the ground does not rush by.
      const wanted = way * 0.9;
      const middle = Math.sqrt(from.height * to.height);
      this.flight = { from, to: { ...to, lng: from.lng + wrap(to.lng - from.lng) }, climb: Math.max(0, Math.log(wanted / middle)), start: 0, time: seconds * 1000 };
    }
    this.render();
  }

  /** A finger went from one spot to the next. In points of the layout. */
  drag(x: number, y: number, dx: number, dy: number) {
    this.flight = null;
    this.speed = { x: 0, y: 0 };
    this.shift(x, y, dx, dy);
    this.render();
  }

  private shift(x: number, y: number, dx: number, dy: number) {
    const d = this.options.density;
    const view = viewOf(this.camera, this.size.width, this.size.height, this.lift);
    const from = unproject(view, (x - dx) * d, (y - dy) * d);
    const to = unproject(view, x * d, y * d);
    let lat: number;
    let lng: number;
    if (from && to && this.camera.height < 0.6) {
      lat = from.lat - to.lat;
      lng = wrap(from.lng - to.lng);
    } else {
      // From far away, and outside of the ball: the speed of the ground in the middle
      const perPixel = this.camera.height / view.focal;
      lat = dy * d * perPixel;
      lng = (-dx * d * perPixel) / Math.max(0.35, Math.cos(this.camera.lat));
    }
    this.camera.lat = clamp(this.camera.lat + clamp(lat, -0.4, 0.4), -MOST_LAT, MOST_LAT);
    this.camera.lng += clamp(lng, -0.4, 0.4);
  }

  /** The finger left the screen while moving. Points per second. */
  fling(vx: number, vy: number) {
    if (this.options.reducedMotion || Math.hypot(vx, vy) < 60) return;
    const most = 2600;
    this.speed = { x: clamp(vx, -most, most), y: clamp(vy, -most, most) };
    this.render();
  }

  pinch(scale: number, x: number, y: number) {
    this.flight = null;
    this.speed = { x: 0, y: 0 };
    this.camera = this.zoomed(1 / clamp(scale, 0.5, 2), x, y, this.camera);
    this.render();
  }

  /** Stops everything that moves by itself */
  hold() {
    this.flight = null;
    this.speed = { x: 0, y: 0 };
  }

  // ---------- Asking ----------

  /** Where a point of the ground is on the screen, in points of the layout. null: on the other side */
  where(lat: number, lng: number) {
    const p = this.view && project(this.view, onBall(lat * RAD, lng * RAD));
    return p ? { x: p.x / this.options.density, y: p.y / this.options.density } : null;
  }

  /** The mark under a finger, if there is one close enough */
  markAt(x: number, y: number, reach = 22): Mark | null {
    if (!this.view) return null;
    let best: Mark | null = null;
    let least = reach * this.options.density;
    const shown = this.camera.height < NEARBY ? this.marks.length : Math.min(FAMOUS, this.marks.length);
    for (let i = 0; i < shown; i++) {
      const p = project(this.view, this.markPoints[i]);
      if (!p) continue;
      const away = Math.hypot(p.x - x * this.options.density, p.y - y * this.options.density);
      if (away < least) [least, best] = [away, this.marks[i]];
    }
    return best;
  }

  groundAt(x: number, y: number) {
    const p = this.view && unproject(this.view, x * this.options.density, y * this.options.density);
    return p ? { lat: p.lat / RAD, lng: p.lng / RAD } : null;
  }

  // ---------- Drawing ----------

  render() {
    if (!this.frame && !this.closed) this.frame = requestAnimationFrame(this.draw);
  }

  /** Moves the camera on. true while there is more to come */
  private step(now: number): boolean {
    const seconds = Math.min(0.05, this.last ? (now - this.last) / 1000 : 0.016);
    this.last = now;
    let more = false;
    if (Math.abs(this.liftTo - this.lift) > 0.5) {
      this.lift += (this.liftTo - this.lift) * Math.min(1, seconds * 9);
      more = true;
    } else this.lift = this.liftTo;

    const f = this.flight;
    if (f) {
      f.start ||= now;
      const t = Math.min(1, (now - f.start) / f.time);
      const at = ease(t);
      const between = (a: number, b: number) => a + (b - a) * at;
      this.camera = {
        lat: between(f.from.lat, f.to.lat),
        lng: between(f.from.lng, f.to.lng),
        height: clamp(Math.exp(between(Math.log(f.from.height), Math.log(f.to.height)) + f.climb * Math.sin(Math.PI * at)), LOWEST, HIGHEST),
      };
      if (t < 1) more = true;
      else {
        this.camera = { ...f.to, lng: wrap(f.to.lng) };
        this.flight = null;
      }
    } else if (this.speed.x || this.speed.y) {
      const { density } = this.options;
      this.shift(this.size.width / 2 / density, this.middleY / density, this.speed.x * seconds, this.speed.y * seconds);
      const rest = Math.exp(-seconds * 3.4);
      this.speed = { x: this.speed.x * rest, y: this.speed.y * rest };
      if (Math.hypot(this.speed.x, this.speed.y) < 12) this.speed = { x: 0, y: 0 };
      more = true;
    }
    return more;
  }

  private draw = (now: number) => {
    this.frame = 0;
    if (this.closed) return;
    const { gl, options, textures } = this;
    const more = this.step(now);
    const stand = [this.camera.lat, this.camera.lng, this.camera.height, this.lift, this.size.width, this.size.height].join();
    const moved = stand !== this.stand;
    this.stand = stand;
    this.view = viewOf(this.camera, this.size.width, this.size.height, this.lift);
    this.turn++;
    textures.upload();

    const { view } = this;
    const pixels = clamp(options.density * 150, 256, 460);
    const base = visibleTiles(view, BASE, 1);
    const sharp = visibleTiles(view, DEEPEST, pixels).filter((t) => t.z > BASE);
    // On a long flight the pictures of its end are asked for at once: those on the way would come too late anyway.
    const goal = this.flight && this.flight.time > 600 ? this.flight.to : null;
    if (goal) this.ask(base, visibleTiles(viewOf(goal, this.size.width, this.size.height, this.lift), DEEPEST, pixels).filter((t) => t.z > BASE), goal.height);
    else this.ask(base, sharp);

    gl.clearColor(0.012, 0.031, 0.086, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    this.drawSpace();
    this.drawGround([...base, ...sharp]);
    this.drawLines();
    this.drawMarks();
    gl.endFrameEXP?.();
    this.forget();

    if (moved) {
      if (!this.moving) options.onMove();
      this.moving = true;
    }
    if (more) return this.render();
    this.last = 0;
    if (this.moving) {
      this.moving = false;
      options.onRest();
    }
    if (!this.state && (textures.loaded >= base.length || !textures.busy)) this.tell();
  };
  /** The camera and the size of the last drawing */
  private stand = "";

  private tell() {
    if (this.closed) return;
    const state = this.textures.loaded || !this.textures.failed ? "ready" : "offline";
    if (state === this.state) return;
    this.state = state;
    this.options.onState(state);
  }

  /** 0 above the height `from`, 1 below `to`, and a smooth change between them */
  private below(from: number, to: number, height = this.camera.height) {
    const way = clamp((from - height) / (from - to), 0, 1);
    return way * way * (3 - 2 * way);
  }

  /** Asks for the pictures of this view: first the whole Earth, then a coarse one of each region, then the sharp ones. */
  private ask(base: Tile[], sharp: Tile[], height?: number) {
    const { layer } = this.options;
    const near = this.below(DETAIL_BELOW, DETAIL_ONLY, height);
    const close = this.below(LIGHTS_ABOVE, NO_LIGHTS, height);
    const urls: string[] = [];
    const wish = (t: Tile) => {
      if (layer !== "night" && (near < 1 || t.z === BASE)) urls.push(dayUrl(upTo(t, DAY_DEEPEST)));
      if (layer === "night" ? close : near) urls.push(detailUrl(t));
      if (layer !== "satellite" && close < 1) urls.push(urlOf(NIGHT, upTo(t, 8)));
      if (this.overlay) urls.push(urlOf(this.overlay.url, upTo(t, this.overlay.maxLevel)));
    };
    base.forEach(wish);
    for (const t of sharp) if (t.z > BASE + 3) wish(upTo(t, t.z - 3));
    sharp.forEach(wish);
    this.textures.want(urls);
  }

  /** The sharpest picture there is for a tile, and the part of it to use */
  private picture(t: Tile, url: (t: Tile) => string, deepest: number, none: WebGLTexture): [WebGLTexture, [number, number, number]] {
    for (let from = upTo(t, deepest); ; from = parentOf(from)) {
      const texture = this.textures.get(url(from));
      if (texture) return [texture, windowIn(from, t)];
      if (!from.z) return [none, [0, 0, 1]];
    }
  }

  private net(t: Tile): Net {
    const key = tileKey(t);
    let net = this.nets.get(key);
    if (!net) {
      const { middle, points, rows } = netPoints(t);
      net = { corners: buffer(this.gl, points), middle, steps: netOf(t.z), rows, used: 0 };
      this.nets.set(key, net);
    }
    net.used = this.turn;
    return net;
  }

  /** The order of corners is the same for all nets of one shape. */
  private order(steps: number, rows: number) {
    const { gl } = this;
    const key = `${steps}:${rows}`;
    let order = this.orders.get(key);
    if (!order) {
      const list: number[] = [];
      for (let row = 0; row < rows; row++)
        for (let col = 0; col < steps; col++) {
          const a = row * (steps + 1) + col;
          const c = a + steps + 1;
          list.push(a, c, a + 1, a + 1, c, c + 1);
        }
      order = { buffer: gl.createBuffer()!, count: list.length };
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, order.buffer);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(list), gl.STATIC_DRAW);
      this.orders.set(key, order);
    }
    return order;
  }

  private common(p: Program) {
    const { east, north, up, focal, width, height, lift, at } = this.view;
    p.use();
    p.set("axes", [east[0], north[0], up[0], east[1], north[1], up[1], east[2], north[2], up[2]]);
    p.set("lens", [(2 * focal) / width, (2 * focal) / height, (2 * lift) / height]);
    p.set("eye", at);
  }

  private drawSpace() {
    const { gl, view } = this;
    const { sky, stars } = this.programs;
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    sky.use();
    sky.set("middle", [view.width / 2, view.height / 2 + view.lift]);
    sky.set("focal", view.focal);
    sky.set("far", 1 + this.camera.height);
    sky.set("tall", view.height);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.screen);
    sky.read(2, ["p", 2, 0]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    sky.done();
    if (this.camera.height < 0.3) return; // the ground fills the screen

    gl.enable(gl.BLEND);
    this.common(stars);
    stars.set("size", 2.2 * this.options.density);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.stars.buffer);
    stars.read(4, ["star", 4, 0]);
    gl.drawArrays(gl.POINTS, 0, this.stars.count);
    stars.done();
  }

  private drawGround(tiles: Tile[]) {
    const { gl, view, overlay, textures } = this;
    const { ground } = this.programs;
    const { layer } = this.options;
    gl.enable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    this.common(ground);
    ground.sampler("day", 0);
    ground.sampler("night", 1);
    ground.sampler("extra", 2);
    ground.sampler("detail", 3);
    const near = this.below(DETAIL_BELOW, DETAIL_ONLY);
    const close = this.below(LIGHTS_ABOVE, NO_LIGHTS);
    ground.set("close", close);
    ground.set("sun", sunAt(new Date()));
    ground.set("live", layer === "daynight" ? 1 : 0);
    ground.set("dark", layer === "night" ? 1 : 0);
    ground.set("over", overlay ? (overlay.solid ? 1 : 0.85) : 0);
    const bind = (unit: number, name: string, [texture, part]: [WebGLTexture, [number, number, number]]) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      ground.set(name, part);
    };
    const none: [WebGLTexture, [number, number, number]] = [textures.blank, [0, 0, 1]];
    for (const t of tiles) {
      const net = this.net(t);
      const order = this.order(net.steps, net.rows);
      const d: Vec = [net.middle[0] - view.at[0], net.middle[1] - view.at[1], net.middle[2] - view.at[2]];
      ground.set("middle", net.middle);
      ground.set("shift", [view.east, view.north, view.up].map((axis) => d[0] * axis[0] + d[1] * axis[1] + d[2] * axis[2]));
      bind(0, "dayAt", layer === "night" ? none : this.picture(t, dayUrl, DAY_DEEPEST, textures.blank));
      const detail = (layer === "night" ? close : near) ? this.picture(t, detailUrl, DEEPEST, textures.blank) : none;
      bind(3, "detailAt", detail);
      ground.set("near", detail[0] === textures.blank ? 0 : near);
      bind(1, "nightAt", layer === "satellite" ? none : this.picture(t, (from) => urlOf(NIGHT, from), 8, textures.blank));
      bind(2, "extraAt", overlay ? this.picture(t, (from) => urlOf(overlay.url, from), overlay.maxLevel, textures.clear) : none);
      gl.bindBuffer(gl.ARRAY_BUFFER, net.corners);
      ground.read(5, ["p", 3, 0], ["uv", 2, 3]);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, order.buffer);
      gl.drawElements(gl.TRIANGLES, order.count, gl.UNSIGNED_SHORT, 0);
    }
    ground.done();
    gl.activeTexture(gl.TEXTURE0);
  }

  private drawLines() {
    const { gl, view } = this;
    const { line } = this.programs;
    const { density } = this.options;
    const thick = (points: number) => [(points * density) / view.width, (points * density) / view.height];
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    this.common(line);
    line.set("thick", thick(0.8));
    line.set("color", color("#dbe8ff", this.camera.height > 1.5 ? 0.38 : 0.5));
    this.borders.draw(line);
    line.set("thick", thick(2.2));
    line.set("color", color("#ffcb7d"));
    this.outline.draw(line);
    line.done();
  }

  private drawMarks() {
    const { gl, markBuffer, pin } = this;
    const { dot } = this.programs;
    const { density } = this.options;
    const points = (from: WebGLBuffer, count: number, size: number, fill: number[], edge: number[], inner: number) => {
      dot.set("size", size * density);
      dot.set("fill", fill);
      dot.set("edge", edge);
      dot.set("inner", inner);
      dot.set("soft", 2 / (size * density) + 0.04);
      gl.bindBuffer(gl.ARRAY_BUFFER, from);
      dot.read(3, ["p", 3, 0]);
      gl.drawArrays(gl.POINTS, 0, count);
    };
    this.common(dot);
    const near = this.camera.height < NEARBY;
    if (markBuffer) points(markBuffer, near ? this.marks.length : Math.min(FAMOUS, this.marks.length), near ? 13 : 10, color("#ffcb7d"), color("#050b1c", 0.75), 0.7);
    if (pin) points(pin.buffer, 1, 24, color("#ffffff"), color("#ffcb7d"), 0.66);
    dot.done();
    gl.disable(gl.BLEND);
  }

  /** Nets of tiles that have not been drawn for a while */
  private forget() {
    if (this.nets.size < 500) return;
    for (const [key, net] of this.nets)
      if (net.used < this.turn - 60) {
        this.gl.deleteBuffer(net.corners);
        this.nets.delete(key);
      }
  }

  close() {
    this.closed = true;
    cancelAnimationFrame(this.frame);
    clearInterval(this.clock);
    clearTimeout(this.late);
    this.textures.close();
  }
}

/** Always the same sky: the numbers come from a fixed row, not from chance. */
function starField(gl: GL, count: number) {
  const data = new Float32Array(count * 4);
  let seed = 7;
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < count; i++) {
    const p = onBall(Math.asin(next() * 2 - 1), next() * 2 * Math.PI);
    data.set([...p, 0.25 + 0.75 * next() ** 3], i * 4);
  }
  return { buffer: buffer(gl, data), count };
}
