import type { LoadPicture } from "./picture";
import type { GL } from "./program";

export interface Entry {
  texture?: WebGLTexture;
  used: number;
  loading: boolean;
  /** Not asked for again before this moment */
  rest: number;
}

const AT_ONCE = 6;
const PER_FRAME = 3;
/** Milliseconds. Opening a picture keeps the fingers waiting, on a weak phone for 5 of them and more. */
const TIME = 6;
const REST = 15000;

/** Map pictures on the graphics chip: loads the wanted ones in their order and drops the ones not seen for longest. */
export class Textures {
  /** Stands in for a picture that is not here yet */
  readonly blank: WebGLTexture;
  readonly clear: WebGLTexture;
  loaded = 0;
  failed = 0;
  /** Changes with every picture that comes or goes */
  version = 0;
  private entries = new Map<string, Entry>();
  private queue: string[] = [];
  private active = 0;
  private arrived: { url: string; source: unknown }[] = [];
  private turn = 0;
  private closed = false;

  constructor(
    private gl: GL,
    private load: LoadPicture,
    private changed: () => void,
    public most = 190,
  ) {
    this.blank = this.onePixel(10, 29, 63, 255);
    this.clear = this.onePixel(0, 0, 0, 0);
  }

  private onePixel(...color: number[]) {
    const { gl } = this;
    const texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(color));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    return texture;
  }

  get(url: string): Entry | undefined {
    const e = this.entries.get(url);
    return e?.texture ? e : undefined;
  }

  /** Whoever draws a picture says so, or it is dropped one day. */
  use(e: Entry): WebGLTexture {
    e.used = this.turn;
    return e.texture!;
  }

  /** The pictures this frame would like to have, the most important first */
  want(urls: Iterable<string>) {
    const now = Date.now();
    this.queue = [];
    for (const url of new Set(urls)) {
      const e = this.entries.get(url);
      if (!e || (!e.texture && !e.loading && e.rest <= now)) this.queue.push(url);
    }
    this.fill();
  }

  get busy() {
    return this.active > 0 || this.queue.length > 0 || this.arrived.length > 0;
  }

  private fill() {
    while (!this.closed && this.active < AT_ONCE && this.queue.length) {
      const url = this.queue.shift()!;
      const e: Entry = this.entries.get(url) ?? { used: this.turn, loading: false, rest: 0 };
      e.loading = true;
      this.entries.set(url, e);
      this.active++;
      this.load(url)
        .then(
          (source) => this.arrived.push({ url, source }),
          () => {
            e.loading = false;
            e.rest = Date.now() + REST;
            this.failed++;
          },
        )
        .finally(() => {
          this.active--;
          if (this.closed) return;
          this.fill();
          this.changed();
        });
    }
  }

  /** Called once per frame: hands a few new pictures to the graphics chip, so that no frame takes long. While something moves, one at most. */
  upload(moving: boolean) {
    const { gl } = this;
    this.turn++;
    if (!this.arrived.length) return;
    const start = performance.now();
    for (let done = 0; this.arrived.length && done < (moving ? 1 : PER_FRAME) && performance.now() - start < TIME; done++) {
      const { url, source } = this.arrived.shift()!;
      const e = this.entries.get(url);
      if (!e) continue;
      e.loading = false;
      const texture = gl.createTexture()!;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      try {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source as TexImageSource);
      } catch {
        gl.deleteTexture(texture); // a damaged file
        e.rest = Date.now() + REST;
        this.failed++;
        continue;
      }
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      e.texture = texture;
      e.used = this.turn;
      this.loaded++;
      this.version++;
    }
    this.tidy();
    if (this.arrived.length) this.changed();
  }

  private tidy() {
    const held = [...this.entries].filter(([, e]) => e.texture);
    if (held.length <= this.most) return;
    held.sort(([, a], [, b]) => a.used - b.used);
    for (const [url, e] of held.slice(0, held.length - this.most)) {
      if (e.used === this.turn) return;
      this.gl.deleteTexture(e.texture!);
      this.entries.delete(url);
      this.version++;
    }
  }

  close() {
    this.closed = true;
    this.queue = [];
    this.arrived = [];
  }
}
