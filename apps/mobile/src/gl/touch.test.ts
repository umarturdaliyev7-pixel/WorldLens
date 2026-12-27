import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Touch } from "./touch";

const did = { hold: vi.fn(), drag: vi.fn(), pinch: vi.fn(), fling: vi.fn(), tap: vi.fn(), doubleTap: vi.fn() };
let touch: Touch;
const at = (x: number, y: number, id = 1) => ({ id, x, y });

beforeEach(() => {
  vi.useFakeTimers();
  Object.values(did).forEach((f) => f.mockClear());
  touch = new Touch(did);
});
afterEach(() => void vi.useRealTimers());

it("tells one touch from two", () => {
  touch.set([at(50, 60)], 0);
  touch.set([at(53, 62)], 40); // the finger shakes a little
  touch.set([], 80);
  expect(did.tap).not.toHaveBeenCalled();
  vi.advanceTimersByTime(300);
  expect(did.tap).toHaveBeenCalledExactlyOnceWith(50, 60);

  touch.set([at(50, 60)], 1000);
  touch.set([], 1050);
  touch.set([at(55, 64)], 1200);
  touch.set([], 1260);
  vi.advanceTimersByTime(300);
  expect(did.doubleTap).toHaveBeenCalledOnce();
  expect(did.tap).toHaveBeenCalledOnce();
  expect(did.drag).not.toHaveBeenCalled();
});

it("drags the whole way and flings with the last speed", () => {
  touch.set([at(100, 100)], 0);
  touch.set([at(105, 100)], 16);
  touch.set([at(120, 100)], 32);
  touch.set([at(140, 100)], 48);
  touch.set([], 60);
  expect(did.drag.mock.calls.reduce((sum, c) => sum + c[2], 0)).toBe(40);
  expect(did.fling).toHaveBeenCalledOnce();
  expect(did.fling.mock.calls[0][0]).toBeGreaterThan(500);
  vi.advanceTimersByTime(500);
  expect(did.tap).not.toHaveBeenCalled();
});

it("does not fling when the finger has stopped before it was lifted", () => {
  touch.set([at(0, 0)], 0);
  touch.set([at(60, 0)], 30);
  touch.set([], 400);
  expect(did.fling).not.toHaveBeenCalled();
});

it("pinches around the middle, without a jump when a finger comes or goes", () => {
  touch.set([at(100, 100)], 0);
  touch.set([at(100, 100), at(200, 100, 2)], 20);
  touch.set([at(50, 100), at(250, 100, 2)], 40);
  expect(did.pinch).toHaveBeenCalledExactlyOnceWith(2, 150, 100);
  touch.set([at(250, 100, 2)], 60);
  touch.set([at(255, 100, 2)], 80);
  expect(did.drag).toHaveBeenCalledExactlyOnceWith(255, 100, 5, 0);
  touch.set([], 90);
  vi.advanceTimersByTime(500);
  expect(did.tap).not.toHaveBeenCalled();
});
