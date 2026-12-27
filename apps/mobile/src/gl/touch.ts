export interface Finger {
  id: string | number;
  x: number;
  y: number;
}
/** What fingers can ask for. Positions in points of the layout, speeds in points per second. */
export interface Touched {
  /** The first finger is down: whatever moves by itself stops */
  hold(): void;
  drag(x: number, y: number, dx: number, dy: number): void;
  pinch(scale: number, x: number, y: number): void;
  fling(vx: number, vy: number): void;
  tap(x: number, y: number): void;
  doubleTap(x: number, y: number): void;
}

/** A finger never stays perfectly still: up to here it is a touch, not a drag. */
const SLOP = 8;
const TAP = 400;
const SECOND_TAP = 260;
const MEMORY = 90;

/** Tells dragging, pinching and touching apart from the raw fingers. */
export class Touch {
  private fingers: Finger[] = [];
  private down: { x: number; y: number; at: number } | null = null;
  private dragging = false;
  private trail: { x: number; y: number; at: number }[] = [];
  private waiting: { x: number; y: number; at: number; timer: ReturnType<typeof setTimeout> } | null = null;

  constructor(private does: Touched) {}

  /** All fingers that are on the screen now, after every change */
  set(fingers: Finger[], at: number) {
    const before = this.fingers;
    this.fingers = fingers;
    if (!before.length && fingers.length) {
      const { x, y } = fingers[0];
      this.does.hold();
      this.down = fingers.length === 1 ? { x, y, at } : null;
      this.dragging = false;
      this.trail = [{ x, y, at }];
      return;
    }
    if (!fingers.length) return this.lift(at);
    const same = fingers.length === before.length && fingers.every((f) => before.some((b) => b.id === f.id));
    if (!same) {
      // A finger came or went: go on from here without a jump.
      this.down = null;
      this.dragging = true;
      this.trail = [];
      return;
    }
    if (fingers.length === 1) this.one(fingers[0], before[0], at);
    else this.two(fingers, before);
  }

  private one(now: Finger, before: Finger, at: number) {
    if (!this.dragging) {
      if (this.down && Math.hypot(now.x - this.down.x, now.y - this.down.y) < SLOP) {
        this.fingers = [{ ...now, x: before.x, y: before.y }]; // the way so far counts when the drag begins
        return;
      }
      this.dragging = true;
      this.down = null;
    }
    this.does.drag(now.x, now.y, now.x - before.x, now.y - before.y);
    this.trail = [...this.trail.filter((t) => at - t.at < MEMORY), { x: now.x, y: now.y, at }];
  }

  private two(now: Finger[], before: Finger[]) {
    const [a, b] = now;
    const [c, d] = [a, b].map((f) => before.find((o) => o.id === f.id)!);
    const middle = (p: Finger, q: Finger) => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
    const to = middle(a, b);
    const from = middle(c, d);
    const spread = (p: Finger, q: Finger) => Math.max(1, Math.hypot(p.x - q.x, p.y - q.y));
    if (to.x !== from.x || to.y !== from.y) this.does.drag(to.x, to.y, to.x - from.x, to.y - from.y);
    this.does.pinch(spread(a, b) / spread(c, d), to.x, to.y);
  }

  private lift(at: number) {
    const { down, trail } = this;
    if (down && at - down.at < TAP) return this.tapped(down.x, down.y, at);
    const [first, last] = [trail[0], trail.at(-1)];
    if (!this.dragging || !first || !last || at - last.at > MEMORY || last.at - first.at < 10) return;
    const seconds = (last.at - first.at) / 1000;
    this.does.fling((last.x - first.x) / seconds, (last.y - first.y) / seconds);
  }

  private tapped(x: number, y: number, at: number) {
    const w = this.waiting;
    if (w) clearTimeout(w.timer);
    this.waiting = null;
    if (w && at - w.at < SECOND_TAP + TAP && Math.hypot(x - w.x, y - w.y) < 40) return this.does.doubleTap(x, y);
    this.waiting = {
      x,
      y,
      at,
      timer: setTimeout(() => {
        this.waiting = null;
        this.does.tap(x, y);
      }, SECOND_TAP),
    };
  }

  close() {
    if (this.waiting) clearTimeout(this.waiting.timer);
  }
}
