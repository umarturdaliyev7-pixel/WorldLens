import { onBall, RAD } from "./math";
import { buffer, type GL, type Program } from "./program";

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

/** Lines on the ball that are as thick on the screen as wanted */
export class Strips {
  private parts: { corners: WebGLBuffer; pieces: number }[] = [];
  private order: WebGLBuffer;

  constructor(private gl: GL) {
    this.order = gl.createBuffer()!;
    const order = new Uint16Array(MOST * 6);
    for (let i = 0; i < MOST; i++) order.set([0, 1, 2, 2, 1, 3].map((n) => i * 4 + n), i * 6);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.order);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, order, gl.STATIC_DRAW);
  }

  set(lines: readonly (readonly number[])[][]) {
    const { gl } = this;
    for (const p of this.parts) gl.deleteBuffer(p.corners);
    this.parts = stripData(lines).map((data) => ({ corners: buffer(gl, data), pieces: data.length / SIZE / 4 }));
  }

  draw(program: Program) {
    const { gl } = this;
    if (!this.parts.length) return;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.order);
    for (const p of this.parts) {
      gl.bindBuffer(gl.ARRAY_BUFFER, p.corners);
      program.read(SIZE, ["here", 3, 0], ["there", 3, 3], ["side", 1, 6]);
      gl.drawElements(gl.TRIANGLES, p.pieces * 6, gl.UNSIGNED_SHORT, 0);
    }
  }
}
