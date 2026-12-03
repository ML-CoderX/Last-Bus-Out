import { expect, it } from "vitest";
import { Shift, levels, replay } from "./engine";
const scripts = [
  "0AM 8AS 17AM 26AS",
  "0AM 0BS 8BM 8AS 26AM 26BS",
  "0AM 0BS 0CD 8AS 8BJ 20AM 20CM 42AH 42BS 58AM",
];
scripts.forEach((script, i) =>
  it("replays " + levels[i].name, () => {
    const log = script
      .split(" ")
      .map((s, seq) => ({
        tick: 20 * Number(s.slice(0, -2)),
        bus: s.at(-2)!,
        to: s.at(-1)!,
        seq,
      }));
    const s = replay(levels[i], log);
    expect([s.delivered, s.abandoned, s.stars, s.score]).toEqual([
      [6, 10, 24][i],
      0,
      3,
      [600, 1000, 2400][i],
    ]);
    const times = s.events
      .filter((e) => e.type === "delivery" && e.count)
      .map((e) => e.tick / 20);
    expect(times).toEqual(
      [
        [17, 35],
        [17, 25, 35, 43],
        [8, 16, 17, 28, 29, 50, 52, 68],
      ][i],
    );
  }),
);
it("validates before boarding, enforces capacity and destination, and protects boarded riders", () => {
  const s = new Shift(levels[0]),
    b = s.buses[0];
  b.node = "M";
  s.riders = Array.from({ length: 6 }, (_, i) => ({
    from: "M",
    to: i === 5 ? "D" : "S",
    deadline: 1,
  }));
  expect(s.dispatch(b, "J")).toBe(false);
  expect(s.riders.length).toBe(6);
  s.input([
    { bus: "A", to: "S", tick: 0, seq: 0 },
    { bus: "A", to: "D", tick: 0, seq: 1 },
  ]);
  expect([b.load, s.riders.length]).toEqual([4, 2]);
  s.step();
  expect(s.abandoned).toBe(2);
});
