import { it, expect } from "vitest";
import { Shift, levels, route, road, type Command } from "./engine";
const command = (tick: number, bus: string, to: string, seq = 0): Command => ({
  tick,
  bus,
  to,
  seq,
});
it("expires before boarding on the deadline and rejects an unreachable stop", () => {
  const s = new Shift(levels[0]);
  s.buses[0].node = "M";
  expect(s.dispatch(s.buses[0], "H")).toBe(false);
  expect(s.started).toBe(false);
  s.started = true;
  s.riders.forEach((r) => (r.deadline = 1));
  s.step([command(1, "A", "S")]);
  expect([s.abandoned, s.buses[0].load]).toEqual([3, 0]);
});
it.each([9, 8])(
  "scores only for a completed dwell at the %i-second bell",
  (duration) => {
    const s = new Shift({ ...levels[0], duration, buses: ["M"] });
    s.input([command(0, "A", "S")]);
    while (!s.done) {
      expect(s.delivered).toBe(0);
      s.step([command(s.tick + 1, "A", "M")]);
    }
    expect(s.delivered).toBe(duration === 9 ? 3 : 0);
    expect(s.events.filter((e) => e.type === "dispatch")).toHaveLength(1);
  },
);
it("passes intermediate stops without servicing them", () => {
  const s = new Shift(levels[0]);
  s.input([command(0, "A", "S")]);
  for (let i = 0; i < 140; i++) s.step();
  expect(s.buses[0]).toMatchObject({ state: "travel", node: "M", load: 0 });
  expect(s.riders.length).toBe(3);
});
it("every wave is reachable", () => {
  for (const l of levels)
    for (const w of l.waves)
      expect(route(l, w.origin, w.destination)?.cost).toBeGreaterThan(0);
});
it("preserves the event timeline across frame rates and simultaneous bridge requests", () => {
  function run(hz: number) {
    const s = new Shift(levels[1]);
    s.input([command(0, "A", "M"), command(0, "B", "S")]);
    let ms = 0;
    while (!s.done) {
      ms += 1000 / hz;
      while (ms >= 50 && !s.done) {
        ms -= 50;
        s.step(
          s.tick === 159
            ? [command(160, "B", "M"), command(160, "A", "S", 1)]
            : [],
        );
        expect(
          s.buses.filter(
            (b) => b.state === "travel" && road(b.node, b.path[0]) === "MS",
          ).length,
        ).toBeLessThan(2);
        if (s.tick === 160) expect(s.buses[0].state).toBe("travel");
      }
    }
    return [s.events, s.score, s.stars];
  }
  expect(run(30)).toEqual(run(120));
});
