import { Regions, Strips } from "./lines";
import { clamp, EARTH, HOME_HEIGHT, onBall, project, RAD, sunAt, unproject, viewOf, wrap, type Camera, type Vec, type View } from "./math";
import type { LoadPicture } from "./picture";
import { buffer, Program, type GL } from "./program";
import { DOT, GROUND, LINE, SKY, STARS } from "./shaders";
import { Textures, type Entry } from "./textures";
import { addressOf, netOf, netPoints, parentOf, tileKey, visibleTiles, windowIn, type Tile } from "./tiles";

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
  /** 0 for a strong phone, up to 2 for a weak one: fewer and bigger pictures of the ground */
  ease: number;
  load: LoadPicture;
  /** false until the first pictures are there; "offline" when none could be loaded */
  onState(state: "ready" | "offline"): void;
  onMove(): void;
  /** The camera stands still: time to write the names. */
  onRest(): void;
  /** Milliseconds that a frame takes while something moves, told every now and then */
  onPace(milliseconds: number): void;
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

/** So many pictures stay with the graphics chip, for a strong phone, a weaker and a weak one. Each takes 1.4 MB. */
const PICTURES = [190, 120, 80];
/** From here on the detailed borders are drawn, above it the plain ones. */
const FINE_BELOW = 1.1;
/** Lower than this the blue edge of the Earth is not in the picture. */
const AIR_ABOVE = 0.12;
/** While the camera moves, new pictures are asked for this often. */
const ASK_EVERY = 120;
/** The camera counts as standing still after so many milliseconds. */
const REST_AFTER = 130;
/** So many frames are measured before anyone hears about the pace. */
const PACE_OF = 40;

const upTo = (t: Tile, level: number): Tile => {
  let up = t;
  while (up.z > level) up = parentOf(up);
  return up;
};
const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const color = (hex: string, a = 1): [number, number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).concat(a) as [number, number, number, number];

/** The sharpest picture there is for a tile, and the part of it to use */
interface Found {
  version: number;
  entry: Entry | null;
  part: [number, number, number];
}

interface Net {
  corners: WebGLBuffer;
  middle: Vec;
  steps: number;
  rows: number;
  used: number;
  found: Map<string, Found>;
}

/** What the shader of the ground can do, see shaders.ts */
const SWITCHES = ["DAY", "DETAIL", "LIGHTS", "EXTRA", "AIR"];
const [WITH_DAY, WITH_DETAIL, WITH_LIGHTS, WITH_EXTRA, WITH_AIR] = [1, 2, 4, 8, 16];

const NOTHING: Found = { version: 0, entry: null, part: [0, 0, 1] };

interface Piece {
  net: Net;
  day: Found | null;
  detail: Found | null;
  night: Found | null;
  extra: Found | null;
}

/** Longitudes as they are, latitude and height in between: the way of a flight */
interface Flight {
  from: Camera;
  to: Camera;
  /** How much higher the middle of the way is */
  climb: number;
  start: number;
  time: number;
  /** The ground at the end of the way */
  tiles?: Tile[];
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

  private programs: Record<"sky" | "stars" | "line" | "dot", Program>;
  private grounds = new Map<number, Program>();
  /** The pictures that the graphics chip has at hand, by their place */
  private bound: (WebGLTexture | null)[] = [];
  private textures: Textures;
  private nets = new Map<string, Net>();
  private orders = new Map<string, { buffer: WebGLBuffer; count: number }>();
  private screen: WebGLBuffer;
  private stars: { buffer: WebGLBuffer; count: number };
  private borders: Strips;
  private fine: Regions;
  private outline: Strips;
  private marks: Mark[] = [];
  private markPoints: Vec[] = [];
  private markBuffer: WebGLBuffer | null = null;
  private pin: { buffer: WebGLBuffer; at: Vec } | null = null;
  private overlay: Overlay | null = null;
  private rings: readonly (readonly number[])[][] = [];
  private pinned: { lat: number; lng: number } | null = null;
  private turn = 0;
  private movedAt = 0;
  private askedAt = 0;
  private resting?: ReturnType<typeof setTimeout>;
  private before = 0;
  private times: number[] = [];
  private clock: ReturnType<typeof setInterval>;
  private late: ReturnType<typeof setTimeout>;

  constructor(
    private gl: GL,
    private options: GlobeOptions,
  ) {
    const program = (source: readonly [string, string]) => new Program(gl, source[0], source[1]);
    this.programs = { sky: program(SKY), stars: program(STARS), line: program(LINE), dot: program(DOT) };
    this.textures = new Textures(gl, options.load, () => this.render(), PICTURES[options.ease]);
    this.screen = buffer(gl, new Float32Array([-1, -1, 3, -1, -1, 3]));
    this.stars = starField(gl, 420);
    this.borders = new Strips(gl);
    this.fine = new Regions(gl);
    this.outline = new Strips(gl);
    gl.disable(gl.DEPTH_TEST);
    gl.cullFace(gl.BACK);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.clock = setInterval(() => this.render(), 60000); // moves the line between day and night
    this.late = setTimeout(() => this.tell(), 9000); // a slow connection must not hide the map forever
    this.home(false);
    // The usual ones now. Made during a flight, they would stop it for a moment.
    for (const switches of [WITH_DAY, WITH_DAY | WITH_AIR, WITH_DAY | WITH_DETAIL, WITH_DAY | WITH_DETAIL | WITH_AIR, WITH_DETAIL, WITH_DETAIL | WITH_AIR]) this.ground(switches);
  }

  // ---------- What the screen asks for ----------

  resize(width: number, height: number) {
    this.size = { width: Math.max(1, width), height: Math.max(1, height) };
    this.gl.viewport(0, 0, this.size.width, this.size.height);
    this.render();
  }

  /** A weaker phone gets a smaller drawing and fewer pictures. */
  setQuality(density: number, ease: number) {
    this.lift *= density / this.options.density;
    this.liftTo *= density / this.options.density;
    Object.assign(this.options, { density, ease });
    this.textures.most = PICTURES[ease];
    this.times = [];
    this.render();
  }

  /** Goes on where another one ended: Android takes the graphics away from an app in the background. */
  takeOver(old: Globe) {
    this.camera = { ...old.camera };
    this.flight = null;
    [this.lift, this.liftTo] = [old.lift, old.liftTo].map((l) => (l * this.options.density) / old.options.density);
    this.setOutline(old.rings);
    if (old.pinned) this.setPin(old.pinned);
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

  /** Plain ones for the view from space */
  setBorders(lines: readonly (readonly number[])[][]) {
    this.borders.set(lines);
    this.render();
  }

  /** Detailed ones for the view from nearby */
  setFineBorders(lines: readonly (readonly number[])[][]) {
    this.fine.set(lines);
    this.render();
  }

  /** The country that is chosen, as its rings */
  setOutline(rings: readonly (readonly number[])[][]) {
    this.rings = rings;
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
    this.pinned = at;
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

  /** Nothing has moved for a moment: time for work that would be felt. */
  get still() {
    return !this.flight && !this.moving && Date.now() - this.movedAt > 400;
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
    const { camera, size, stand } = this;
    const at = [camera.lat, camera.lng, camera.height, this.lift, size.width, size.height];
    const moved = at.some((n, i) => n !== stand[i]);
    this.stand = at;
    this.view = viewOf(camera, size.width, size.height, this.lift);
    this.turn++;
    this.measure(now, moved);
    textures.upload(moved);

    const { view } = this;
    const pixels = clamp(options.density * 150, 256, 460) * (1 + options.ease * 0.15);
    const base = visibleTiles(view, BASE, 1);
    const sharp = visibleTiles(view, DEEPEST, pixels).filter((t) => t.z > BASE);
    if (moved && now - this.askedAt < ASK_EVERY) this.render(); // asked for a little later, also when the finger stops now
    else {
      this.askedAt = now;
      // On a long flight the pictures of its end are asked for at once: those on the way would come too late anyway.
      const goal = this.flight && this.flight.time > 600 ? this.flight : null;
      if (goal) this.ask(base, (goal.tiles ??= visibleTiles(viewOf(goal.to, size.width, size.height, this.lift), DEEPEST, pixels).filter((t) => t.z > BASE)), goal.to.height);
      else this.ask(base, sharp);
    }

    gl.clearColor(0.012, 0.031, 0.086, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    this.drawSpace();
    this.bound = [];
    // Sharp pieces hide the coarse ones under them. Those only fill the hair-thin gaps between two sizes, which nobody sees while the Earth turns.
    if (moved) {
      const hidden = new Set(sharp.map((t) => upTo(t, BASE)));
      this.drawGround(base.filter((t) => !hidden.has(t)));
    } else this.drawGround(base);
    this.drawGround(sharp);
    this.drawLines();
    this.drawMarks();
    gl.endFrameEXP?.();
    this.forget();

    if (moved) {
      if (!this.moving) options.onMove();
      this.moving = true;
      this.movedAt = Date.now();
      this.restLater();
    }
    if (!this.state && (textures.loaded >= base.length || !textures.busy)) this.tell();
    if (more || moved) return this.render(); // the frame after the last movement fills the gaps again
    this.last = 0;
  };
  /** The camera and the size of the last drawing */
  private stand: number[] = [];

  /** A finger that stops for an instant is still moving: the names are written once, not with every frame. */
  private restLater() {
    this.resting ??= setTimeout(() => {
      this.resting = undefined;
      if (this.closed || !this.moving) return;
      if (this.flight || this.speed.x || this.speed.y || Date.now() - this.movedAt < REST_AFTER) return this.restLater();
      this.moving = false;
      this.options.onRest();
    }, REST_AFTER);
  }

  private measure(now: number, moved: boolean) {
    const time = now - this.before;
    this.before = now;
    if (!moved || time > 250) return; // the first frame after a rest says nothing
    this.times.push(time);
    if (this.times.length < PACE_OF) return;
    const sorted = this.times.sort((a, b) => a - b);
    this.times = [];
    this.options.onPace(sorted[PACE_OF >> 1]);
  }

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
      if (layer !== "night" && (near < 1 || t.z === BASE)) urls.push(addressOf(DAY, upTo(t, DAY_DEEPEST)));
      if (layer === "night" ? close : near) urls.push(addressOf(DETAIL, t));
      if (layer !== "satellite" && close < 1) urls.push(addressOf(NIGHT, upTo(t, 8)));
      if (this.overlay) urls.push(addressOf(this.overlay.url, upTo(t, this.overlay.maxLevel)));
    };
    base.forEach(wish);
    for (const t of sharp) if (t.z > BASE + 3) wish(upTo(t, t.z - 3));
    sharp.forEach(wish);
    this.textures.want(urls);
  }

  private picture(t: Tile, net: Net, template: string, deepest: number): Found {
    const { textures } = this;
    let found = net.found.get(template);
    if (found?.version === textures.version) return found;
    for (let from = upTo(t, deepest); ; from = parentOf(from)) {
      const entry = textures.get(addressOf(template, from)) ?? null;
      if (!entry && from.z) continue;
      found = { version: textures.version, entry, part: entry ? windowIn(from, t) : [0, 0, 1] };
      net.found.set(template, found);
      return found;
    }
  }

  private net(t: Tile): Net {
    const key = tileKey(t);
    let net = this.nets.get(key);
    if (!net) {
      const { middle, points, rows } = netPoints(t);
      net = { corners: buffer(this.gl, points), middle, steps: netOf(t.z), rows, used: 0, found: new Map() };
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

  /** The shader with just these switches */
  private ground(switches: number): Program {
    let p = this.grounds.get(switches);
    if (!p) {
      p = new Program(this.gl, GROUND[0], GROUND[1], SWITCHES.filter((_, i) => switches & (1 << i)));
      p.use();
      ["day", "night", "extra", "detail"].forEach((name, unit) => p!.sampler(name, unit));
      this.grounds.set(switches, p);
    }
    return p;
  }

  private bind(unit: number, texture: WebGLTexture) {
    if (this.bound[unit] === texture) return;
    this.bound[unit] = texture;
    this.gl.activeTexture(this.gl.TEXTURE0 + unit);
    this.gl.bindTexture(this.gl.TEXTURE_2D, texture);
  }

  private drawGround(tiles: Tile[]) {
    const { gl, view, overlay, textures } = this;
    const { layer } = this.options;
    const near = this.below(DETAIL_BELOW, DETAIL_ONLY);
    const close = this.below(LIGHTS_ABOVE, NO_LIGHTS);
    const sharpness = layer === "night" ? close : near;
    const always = (layer === "satellite" ? 0 : WITH_LIGHTS) | (overlay ? WITH_EXTRA : 0) | (this.camera.height > AIR_ABOVE ? WITH_AIR : 0);

    // Pieces that need the same shader go together.
    const groups = new Map<number, Piece[]>();
    for (const t of tiles) {
      const net = this.net(t);
      let detail = sharpness ? this.picture(t, net, DETAIL, DEEPEST) : null;
      if (!detail?.entry) detail = null;
      const day = detail && near === 1 && layer !== "night" ? null : layer === "night" ? NOTHING : this.picture(t, net, DAY, DAY_DEEPEST);
      const switches = always | (day ? WITH_DAY : 0) | (detail ? WITH_DETAIL : 0);
      const piece: Piece = { net, day, detail, night: layer === "satellite" ? null : this.picture(t, net, NIGHT, 8), extra: overlay ? this.picture(t, net, overlay.url, overlay.maxLevel) : null };
      const group = groups.get(switches);
      if (group) group.push(piece);
      else groups.set(switches, [piece]);
    }

    gl.enable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    for (const [switches, pieces] of groups) {
      const p = this.ground(switches);
      this.common(p);
      if (switches & WITH_LIGHTS) {
        p.set("close", close);
        p.set("sun", sunAt(new Date()));
        p.set("live", layer === "daynight" ? 1 : 0);
        p.set("dark", layer === "night" ? 1 : 0);
      }
      if (overlay) p.set("over", overlay.solid ? 1 : 0.85);
      if (switches & WITH_DETAIL) p.set("near", near);
      const show = (unit: number, name: string, found: Found | null, none: WebGLTexture) => {
        if (!found) return;
        this.bind(unit, found.entry ? textures.use(found.entry) : none);
        p.set(name, found.part);
      };
      let order: { buffer: WebGLBuffer; count: number } | null = null;
      for (const { net, day, detail, night, extra } of pieces) {
        const next = this.order(net.steps, net.rows);
        const [x, y, z] = [net.middle[0] - view.at[0], net.middle[1] - view.at[1], net.middle[2] - view.at[2]];
        const { east, north, up } = view;
        if (switches & (WITH_AIR | WITH_LIGHTS)) p.set("middle", net.middle);
        p.set("shift", [x * east[0] + y * east[1] + z * east[2], x * north[0] + y * north[1] + z * north[2], x * up[0] + y * up[1] + z * up[2]]);
        show(0, "dayAt", day, textures.blank);
        show(3, "detailAt", detail, textures.blank);
        show(1, "nightAt", night, textures.blank);
        show(2, "extraAt", extra, textures.clear);
        gl.bindBuffer(gl.ARRAY_BUFFER, net.corners);
        p.read(5, ["p", 3, 0], ["uv", 2, 3]);
        if (next !== order) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, next.buffer);
        order = next;
        gl.drawElements(gl.TRIANGLES, next.count, gl.UNSIGNED_SHORT, 0);
      }
      p.done();
    }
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
    const fine = this.camera.height < FINE_BELOW && !this.fine.empty;
    const parts = fine ? this.fine.ready(view) : null;
    if (fine && !parts) this.render();
    if (parts) this.fine.drawParts(line, parts);
    else this.borders.draw(line);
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
    clearTimeout(this.resting);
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
