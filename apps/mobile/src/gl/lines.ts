import { onBall, RAD, type Vec, type View } from "./math";
import { buffer, type GL, type Program } from "./program";
import { sightOf } from "./tiles";

/** Numbers per corner: this end, the other end, which side of the line */
const SIZE = 7;
/** Pieces in one buffer. Corners are counted with 16 bits, four for each piece. */
const MOST = 16000;

/** Turns lines of [longitude, latitude] into thin strips. Four corners for every piece, moved apart on the screen by the shader. */
export function stripData(lines: readonly (readonly number[])[][]): Float32Array[] {
  const total = lines.reduce((n, l) => n + Math.max(0, l.length - 1), 0);
  const parts: Float32Array[] = [];
  let part = new Float32Array(0);
  let at = 0;
  let done = 0;
  for (const line of lines) {
    let a = line.length ? onBall(line[0][1] * RAD, line[0][0] * RAD) : null;
    for (let i = 1; i < line.length; i++) {
      const b = onBall(line[i][1] * RAD, line[i][0] * RAD);
      if (at === part.length) {
        part = new Float32Array(Math.min(MOST, total - done) * 4 * SIZE);
        parts.push(part);
        at = 0;
      }
      for (const [from, to, side] of [
        [a!, b, 1],
        [a!, b, -1],
        [b, a!, -1],
        [b, a!, 1],
      ] as const) {
        part.set(from, at);
        part.set(to, at + 3);
        part[at + 6] = side;
        at += SIZE;
      }
      done++;
      a = b;
    }
  }
  return parts;
}

interface Part {
  corners: WebGLBuffer;
  pieces: number;
}

/** Lines on the ball that are as thick on the screen as wanted */
export class Strips {
  protected order: WebGLBuffer;
  private parts: Part[] = [];

  constructor(protected gl: GL) {
    this.order = gl.createBuffer()!;
    const order = new Uint16Array(MOST * 6);
    for (let i = 0; i < MOST; i++) order.set([0, 1, 2, 2, 1, 3].map((n) => i * 4 + n), i * 6);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.order);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, order, gl.STATIC_DRAW);
  }

  protected make(lines: readonly (readonly number[])[][]): Part[] {
    return stripData(lines).map((data) => ({ corners: buffer(this.gl, data), pieces: data.length / SIZE / 4 }));
  }

  protected paint(program: Program, parts: Part[]) {
    const { gl } = this;
    for (const p of parts) {
      gl.bindBuffer(gl.ARRAY_BUFFER, p.corners);
      program.read(SIZE, ["here", 3, 0], ["there", 3, 3], ["side", 1, 6]);
      gl.drawElements(gl.TRIANGLES, p.pieces * 6, gl.UNSIGNED_SHORT, 0);
    }
  }

  set(lines: readonly (readonly number[])[][]) {
    for (const p of this.parts) this.gl.deleteBuffer(p.corners);
    this.parts = this.make(lines);
  }

  draw(program: Program) {
    if (!this.parts.length) return;
    this.gl.bindBuffer(this.gl.ELEMENT_ARRAY_BUFFER, this.order);
    this.paint(program, this.parts);
  }
}

/** Side of a region in degrees */
const REGION = 20;
/** Long lines are cut into runs of so many pieces, and every run belongs to one region. */
const RUN = 48;
const STEP = 8;

interface Region {
  runs: (readonly number[])[][];
  spots: Vec[];
  middle: Vec;
  reach: number;
  parts?: Part[];
}

/** Very detailed lines. Cut into regions, so that only those on the screen are drawn, and each is made when it is seen for the first time. */
export class Regions extends Strips {
  private regions: Region[] = [];

  override set(lines: readonly (readonly number[])[][]) {
    for (const r of this.regions) for (const p of r.parts ?? []) this.gl.deleteBuffer(p.corners);
    const found = new Map<number, Region>();
    for (const line of lines)
      for (let start = 0; start < line.length - 1; start += RUN) {
        const run = line.slice(start, start + RUN + 1);
        const [lng, lat] = run[run.length >> 1];
        const key = Math.floor((lat + 90) / REGION) * 100 + Math.floor((lng + 180) / REGION);
        let r = found.get(key);
        if (!r) found.set(key, (r = { runs: [], spots: [], middle: onBall(lat * RAD, lng * RAD), reach: 0 }));
        r.runs.push(run);
        for (let i = 0; i < run.length; i += STEP) r.spots.push(onBall(run[i][1] * RAD, run[i][0] * RAD));
        const [x, y] = run[run.length - 1];
        r.spots.push(onBall(y * RAD, x * RAD));
      }
    this.regions = [...found.values()];
    for (const r of this.regions) {
      const sum = r.spots.reduce((a, s) => [a[0] + s[0], a[1] + s[1], a[2] + s[2]], [0, 0, 0]);
      const size = Math.hypot(...sum);
      r.middle = [sum[0] / size, sum[1] / size, sum[2] / size];
      // The lines go on a little between the spots that were looked at.
      r.reach = 0.03 + Math.max(...r.spots.map((s) => Math.hypot(s[0] - r.middle[0], s[1] - r.middle[1], s[2] - r.middle[2])));
      r.spots = [];
    }
  }

  get empty() {
    return !this.regions.length;
  }

  /** The regions on the screen. null while some are still to be made: one is made with every call, more would stop the movement. */
  ready(view: View): Part[] | null {
    const inSight = sightOf(view);
    const seen = this.regions.filter((r) => inSight(r.middle, r.reach));
    const next = seen.find((r) => !r.parts);
    if (next) {
      next.parts = this.make(next.runs);
      next.runs = [];
    }
    return seen.every((r) => r.parts) ? seen.flatMap((r) => r.parts!) : null;
  }

  drawParts(program: Program, parts: Part[]) {
    this.gl.bindBuffer(this.gl.ELEMENT_ARRAY_BUFFER, this.order);
    this.paint(program, parts);
  }
}
