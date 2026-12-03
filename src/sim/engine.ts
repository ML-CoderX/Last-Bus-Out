import first from "../levels/1.json";
import second from "../levels/2.json";
import third from "../levels/3.json";
export const levels = [first, second, third];
export type Level = typeof second;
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
export function road(a: string, b: string) {
  return a + b in seconds ? a + b : b + a;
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
        paths.push({ nodes: [...p.nodes, next], cost: p.cost + seconds[edge] });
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
type Rider = { from: string; to: string; deadline: number };
export class Shift {
  tick = 0;
  started = false;
  delivered = 0;
  abandoned = 0;
  riders: Rider[] = [];
  buses: Bus[];
  events: { tick: number; type: string; bus: string; count: number }[] = [];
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
    return this.tick >= 20 * this.level.duration;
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
    for (const w of this.level.waves.filter((w) => 20 * w.time === this.tick))
      for (let i = 0; i < w.count; i++)
        this.riders.push({
          from: w.origin,
          to: w.destination,
          deadline: this.tick + w.patience * 20,
        });
  }
  dispatch(b: Bus, to: string) {
    if (this.done || b.state !== "idle" || b.node === to) return false;
    const p = route(this.level, b.node, to);
    if (!p) return false;
    this.riders = this.riders.filter((r) => {
      if (r.from === b.node && r.to === to && b.load < this.level.capacity) {
        b.load++;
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
    });
    return true;
  }
  grant() {
    for (const b of this.buses
      .filter((b) => b.state === "waiting")
      .sort((a, b) => a.since - b.since || a.id.localeCompare(b.id))) {
      const e = road(b.node, b.path[0]);
      if (
        this.level.oneLane.includes(e) &&
        this.buses.some(
          (o) => o.state === "travel" && road(o.node, o.path[0]) === e,
        )
      )
        continue;
      if (this.tick - b.since > this.longest.ticks)
        this.longest = { bus: b.id, ticks: this.tick - b.since };
      b.state = "travel";
      b.since = this.tick;
      b.end = this.tick + 20 * seconds[e];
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
        });
        b.load = 0;
        b.state = "idle";
      }
    }
    this.spawn();
    this.riders = this.riders.filter((r) => {
      if (r.deadline !== this.tick) return true;
      this.abandoned++;
      this.expired = names[r.from] + " → " + names[r.to];
      return false;
    });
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
