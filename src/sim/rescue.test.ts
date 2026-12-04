import { expect, it } from "vitest";
import { replay, rescue, Shift } from "./engine";
import { rescueRecap } from "../game/rescue";

function commands(schedule: string) {
  return schedule.split(" ").map((trip, seq) => ({
    bus: "A", to: trip.at(-1)!, tick: 20 * Number(trip.slice(0, -1)), seq,
  }));
}

it.each([
  ["0S 6M 10J 15M 20J 27S 34M 41S 47J 53M", 4, 2, "on the way to Market"],
  ["0J 9M 15S 19M 24J 30S 35M 41S 47J 53M", 5, 4, "at Market"],
])("supports a strong finish and identical retries after %s", (script, seconds, missed, location) => {
  const schedule = commands(String(script));
  const run = replay(rescue, schedule);
  const firstDrop = run.events.find(e => e.type === "delivery")!;
  expect(firstDrop.tick).toBe(Number(seconds) * 20);
  expect(run.delivered).toBeGreaterThanOrEqual(24);
  expect(run.tick).toBeLessThan(1200);
  const firstMiss = run.events.find(e => e.type === "expired")!;
  expect(firstMiss.count).toBe(missed);
  expect(rescueRecap(run)).toContain(String(location));
  expect(run.events).toEqual(replay(rescue, schedule).events);
});

it("keeps the clock still until dispatch and measures last-second pickups at boarding", () => {
  const s = new Shift(rescue);
  for (let i = 0; i < 50; i++) s.step();
  expect(s.tick).toBe(0);
  expect(s.riders).toHaveLength(6);
  const run = replay(rescue, commands("0J 9M 18S"));
  expect(run.events.find(e => e.type === "dispatch" && e.to === "S")).toMatchObject({
    tick: 360, bus: "A", count: 4, stop: "M", boarded: [{ group: 0, count: 4, spareTicks: 20 }],
  });
});

it("ends at the bell with a final load in transit and never awards it early", () => {
  const run = replay(rescue, commands("0J 57M"));
  expect(run.tick).toBe(1200);
  expect(run.delivered).toBe(2);
  expect(run.buses[0].load).toBe(2);
});
