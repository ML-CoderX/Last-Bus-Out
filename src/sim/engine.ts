import first from "../levels/1.json";
import second from "../levels/2.json";
import third from "../levels/3.json";
import rescueTimetable from "../levels/rescue.json";
export const levels = [first, second, third];
export type Level = Omit<typeof second, "waves"> & {
  mode?: string;
  travelSeconds?: Record<string, number>;
  waves: (typeof second.waves[number] & { label?: string })[];
};
export const rescue: Level = rescueTimetable;
export const seconds: Record<string, number> = {
  DM: 7,
  MS: 8,
  SJ: 7,
  MH: 9,
  HS: 9,
  DP: 7,
  PJ: 10,
};
export const names: Record<string, string> = {
  D: "Depot",
  M: "Market",
  S: "School",
  J: "Jetty",
  H: "Hill",
  P: "Park",
};
export function road(a: string, b: string, level?: Level) {
  return a + b in (level?.travelSeconds ?? {}) || a + b in seconds ? a + b : b + a;
}
function travelTime(level: Level, edge: string) {
  return level.travelSeconds?.[edge] ?? seconds[edge];
}
export function route(l: Level, from: string, to: string) {
  const paths = [{ nodes: [from], cost: 0 }];
  while (paths.length) {
    paths.sort(
      (a, b) =>
        a.cost - b.cost || a.nodes.join("").localeCompare(b.nodes.join("")),
    );
    const p = paths.shift()!,
      last = p.nodes.at(-1)!;
    if (last === to) return p;
    for (const edge of l.roads.filter((e) => e.includes(last))) {
      const next = edge.replace(last, "");
      if (!p.nodes.includes(next))
        paths.push({ nodes: [...p.nodes, next], cost: p.cost + travelTime(l, edge) });
    }
  }
}
export type Bus = {
  id: string;
  node: string;
  path: string[];
  state: "idle" | "waiting" | "travel" | "dwell";
  since: number;
  end: number;
  load: number;
};
export type Command = { tick: number; seq: number; bus: string; to: string };
type Rider = { from: string; to: string; deadline: number; group?: number };
type Boarding = { group: number; count: number; spareTicks: number };
export type ShiftEvent = {
  tick: number; bus: string; count: number; stop: string;
} & (
  | { type: "dispatch"; to: string; boarded: Boarding[] }
  | { type: "delivery" }
  | { type: "expired"; group: number; busLocation: string }
);
export class Shift {
  tick = 0;
  started = false;
  delivered = 0;
  abandoned = 0;
  riders: Rider[] = [];
  buses: Bus[];
  events: ShiftEvent[] = [];
  expired = "";
  longest = { bus: "", ticks: 0 };
  constructor(public level: Level) {
    this.buses = level.buses.map((node, i) => ({
      node,
      id: String.fromCharCode(65 + i),
      path: [],
      state: "idle",
      since: 0,
      end: 0,
      load: 0,
    }));
    this.spawn();
  }
  get done() {
    return this.tick >= 20 * this.level.duration ||
      (this.level.mode === "rescue" && this.started &&
        this.tick >= this.level.waves.at(-1)!.time * 20 &&
        !this.riders.length && this.buses.every(b => !b.load));
  }
  get score() {
    return Math.max(0, 100 * this.delivered - 40 * this.abandoned);
  }
  get stars() {
    return this.level.stars.filter(
      (v, i) => this.delivered >= v && (i < 2 || !this.abandoned),
    ).length;
  }
  spawn() {
    for (const [group, w] of this.level.waves.entries()) {
      if (20 * w.time !== this.tick) continue;
      for (let i = 0; i < w.count; i++)
        this.riders.push({
          group,
          from: w.origin,
          to: w.destination,
          deadline: this.tick + w.patience * 20,
        });
    }
  }
  dispatch(b: Bus, to: string) {
    if (this.done || b.state !== "idle" || b.node === to) return false;
    const p = route(this.level, b.node, to);
    if (!p) return false;
    const boarded: Boarding[] = [];
    this.riders = this.riders.filter((r) => {
      if (r.from === b.node && r.to === to && b.load < this.level.capacity) {
        b.load++;
        if (r.group !== undefined) {
          const existing = boarded.find(entry => entry.group === r.group);
          if (existing) existing.count++;
          else boarded.push({ group: r.group, count: 1, spareTicks: r.deadline - this.tick });
        }
        return false;
      }
      return true;
    });
    b.path = p.nodes.slice(1);
    b.state = "waiting";
    b.since = this.tick;
    this.started = true;
    this.events.push({
      tick: this.tick,
      type: "dispatch",
      bus: b.id,
      count: b.load,
      stop: b.node, to, boarded,
    });
    return true;
  }
  grant() {
    for (const b of this.buses
      .filter((b) => b.state === "waiting")
      .sort((a, b) => a.since - b.since || a.id.localeCompare(b.id))) {
      const e = road(b.node, b.path[0], this.level);
      if (
        this.level.oneLane.includes(e) &&
        this.buses.some(
          (o) => o.state === "travel" && road(o.node, o.path[0], this.level) === e,
        )
      )
        continue;
      if (this.tick - b.since > this.longest.ticks)
        this.longest = { bus: b.id, ticks: this.tick - b.since };
      b.state = "travel";
      b.since = this.tick;
      b.end = this.tick + 20 * travelTime(this.level, e);
    }
  }
  input(commands: Command[]) {
    for (const c of [...commands].sort((a, b) => a.seq - b.seq)) {
      const b = this.buses.find((b) => b.id === c.bus);
      if (b) this.dispatch(b, c.to);
    }
    this.grant();
  }
  step(commands: Command[] = []) {
    if (!this.started || this.done) return;
    this.tick++;
    for (const b of this.buses) {
      if (b.end !== this.tick) continue;
      if (b.state === "travel") {
        b.node = b.path.shift()!;
        b.since = this.tick;
        b.state = b.path.length ? "waiting" : "dwell";
        b.end = this.tick + 20;
      } else if (b.state === "dwell") {
        this.delivered += b.load;
        this.events.push({
          tick: this.tick,
          type: "delivery",
          bus: b.id,
          count: b.load,
          stop: b.node,
        });
        b.load = 0;
        b.state = "idle";
      }
    }
    this.spawn();
    const missed = new Map<number, number>();
    this.riders = this.riders.filter((r) => {
      if (r.deadline !== this.tick) return true;
      this.abandoned++;
      if (this.level.mode === "rescue" && r.group !== undefined)
        missed.set(r.group, (missed.get(r.group) ?? 0) + 1);
      this.expired = names[r.from] + " → " + names[r.to];
      return false;
    });
    for (const [group, count] of missed) {
      const b = this.buses[0];
      const busLocation = b.state === "travel"
        ? "on the way to " + names[b.path[0]]
        : "at " + names[b.node];
      this.events.push({ type: "expired", group, count, bus: b.id,
        tick: this.tick, stop: this.level.waves[group].origin, busLocation });
    }
    if (!this.done) this.input(commands);
  }
}
export function replay(level: Level, commands: Command[]) {
  const s = new Shift(level);
  s.input(commands.filter((c) => !c.tick));
  while (s.started && !s.done)
    s.step(commands.filter((c) => c.tick === s.tick + 1));
  return s;
}
