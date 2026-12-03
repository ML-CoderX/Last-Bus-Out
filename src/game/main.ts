import Phaser from "phaser";
import "./style.css";
import {
  Shift,
  levels,
  names,
  route,
  road,
  type Command,
  type Bus,
} from "../sim/engine";
const $ = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const pos: Record<string, number[]> = {
  J: [0.5, 0.085],
  S: [0.5, 0.31],
  M: [0.5, 0.62],
  D: [0.5, 0.85],
  H: [0.18, 0.465],
  P: [0.84, 0.465],
};
const shapes: Record<string, string> = {
  J: "⚓",
  S: "▲",
  M: "◆",
  D: "■",
  H: "⬟",
  P: "●",
};
const save = JSON.parse(localStorage.getItem("lbo") || "{}") as {
  stars?: number[];
  mute?: boolean;
  reduced?: boolean;
  haptic?: boolean;
  logs?: string[];
};
save.stars ??= [0, 0, 0];
save.logs ??= [];
function persist() {
  localStorage.setItem("lbo", JSON.stringify(save));
}
function log(event: string) {
  save.logs!.push(new Date().toISOString() + " " + event);
  persist();
}
const fresh = !save.logs.length;
log("app open");
let index = 0,
  s = new Shift(levels[0]),
  selected = "",
  message = "",
  preview = "",
  pending: Command[] = [],
  seq = 0,
  acc = 0,
  paused = false,
  taught = false,
  shown = false;
const panel = $<HTMLDialogElement>("panel"),
  tokens = $("tokens");
function hint(t: string) {
  message = t;
  $("hint").textContent = t;
}
function popup(
  title: string,
  body: string,
  buttons: [string, () => void, boolean?][],
) {
  paused = true;
  acc = 0;
  panel.replaceChildren();
  const h = document.createElement("h2");
  h.textContent = title;
  panel.append(h);
  if (body) {
    const p = document.createElement("p");
    p.textContent = body;
    panel.append(p);
  }
  for (const [label, fn, disabled] of buttons) {
    const b = document.createElement("button");
    b.textContent = label;
    b.disabled = !!disabled;
    b.onclick = fn;
    panel.append(b);
  }
  if (!panel.open) panel.showModal();
}
panel.oncancel = (e) => e.preventDefault();
function resume() {
  panel.close();
  paused = false;
  acc = 0;
}
function select() {
  popup(
    "Choose a shift",
    "",
    levels.map((l, i) => [
      l.name +
        " · " +
        ("★".repeat(save.stars![i]) ||
          (i && !save.stars![i - 1] ? "Locked" : "Open")),
      () => start(i),
      !!i && !save.stars![i - 1],
    ]),
  );
}
function settings() {
  preview = "";
  popup("Shift paused", "", [
    ["Resume", resume],
    [
      "Replay",
      () => {
        log("replay");
        start(index);
      },
    ],
    ["Level select", select],
    [
      "Sound " + (save.mute ? "off" : "on"),
      () => {
        save.mute = !save.mute;
        persist();
        settings();
      },
    ],
    [
      "Reduced motion " + (save.reduced ? "on" : "off"),
      () => {
        save.reduced = !save.reduced;
        persist();
        document.body.classList.toggle("reduced", !!save.reduced);
        settings();
      },
    ],
    [
      "Haptics " + (save.haptic ? "on" : "off"),
      () => {
        save.haptic = !save.haptic;
        persist();
        settings();
      },
    ],
    [
      "Copy playtest log",
      async () => {
        try {
          await navigator.clipboard.writeText(save.logs!.join("\n"));
          panel.lastElementChild!.textContent = "Copied";
        } catch {
          panel.lastElementChild!.textContent = "Clipboard unavailable";
        }
      },
    ],
  ]);
}
$("pause").onclick = settings;
$("mute").onclick = () => {
  save.mute = !save.mute;
  persist();
  hud();
};
document.addEventListener("visibilitychange", () => {
  if (document.hidden && !paused && !s.done) settings();
});
function results() {
  shown = true;
  if (!save.logs!.some((l) => l.endsWith("first round completed")))
    log("first round completed");
  if (index === 0 && s.stars) log("Level 1 pass");
  save.stars![index] = Math.max(save.stars![index], s.stars);
  persist();
  const wait = s.buses
    .filter((b) => b.state === "waiting")
    .reduce(
      (v, b) =>
        s.tick - b.since > v.ticks ? { bus: b.id, ticks: s.tick - b.since } : v,
      s.longest,
    );
  popup(
    "Shift complete",
    "★".repeat(s.stars) +
      "☆".repeat(3 - s.stars) +
      " · " +
      s.score +
      " points. Delivered " +
      s.delivered +
      " / " +
      s.level.stars[0] +
      ". Abandoned " +
      s.abandoned +
      ". Waiting " +
      s.riders.length +
      ". On board " +
      s.buses.reduce((v, b) => v + b.load, 0) +
      ". " +
      (wait.ticks
        ? "Bus " +
          wait.bus +
          " waited " +
          wait.ticks / 20 +
          " seconds at the bridge. "
        : "") +
      (s.expired ? "Queue expired at " + s.expired + "." : ""),
    [
      [
        "Replay",
        () => {
          log("replay");
          start(index);
        },
      ],
      ...(index < 2 && s.stars
        ? [["Next shift", () => start(index + 1)] as [string, () => void]]
        : []),
      ["Level select", select],
    ],
  );
}
let audio: AudioContext | undefined;
function sound() {
  if (save.mute || !audio) return;
  const o = audio.createOscillator(),
    g = audio.createGain();
  o.frequency.value = 740;
  g.gain.setValueAtTime(0.06, audio.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.14);
  o.connect(g);
  g.connect(audio.destination);
  o.start();
  o.stop(audio.currentTime + 0.15);
}
function button(id: string, cls: string) {
  const b = document.createElement("button");
  b.className = "token " + cls;
  b.id = id;
  tokens.append(b);
  return b;
}
function start(i: number) {
  resume();
  index = i;
  s = new Shift(levels[i]);
  selected = preview = "";
  pending = [];
  seq = 0;
  taught = shown = false;
  tokens.replaceChildren();
  $("level").textContent = "SHIFT 0" + (i + 1) + " / 03";
  $("title").textContent = s.level.name;
  for (const n of Object.keys(pos).filter((n) =>
    s.level.roads.some((e) => e.includes(n)),
  )) {
    const el = button("stop" + n, "stop");
    el.innerHTML =
      "<i>" +
      shapes[n] +
      "</i><b>" +
      names[n] +
      '</b><span class="queue"></span>';
    place(el, pos[n]);
    el.onpointerdown = (e) => {
      const b = s.buses.find((o) => o.id === selected);
      if (!b) return;
      el.setPointerCapture(e.pointerId);
      const p = route(s.level, b.node, n);
      if (!p || !p.cost) return;
      preview = n;
      const bridge = p.nodes.some(
        (v, i) => i && s.level.oneLane.includes(road(v, p.nodes[i - 1])),
      );
      hint(
        p.nodes.map((v) => names[v]).join(" → ") +
          " · " +
          p.cost +
          "s" +
          (bridge ? " · One lane · queued buses go first." : ""),
      );
    };
    el.onpointercancel = () => {
      preview = "";
      hint("Choose a destination");
    };
    el.onpointerup = (e) => {
      const target = preview;
      preview = "";
      if (target !== n) return;
      if (!el.contains(document.elementFromPoint(e.clientX, e.clientY))) {
        hint("Choose a destination");
        return;
      }
      const c = {
        tick: s.started ? s.tick + 1 : 0,
        seq: seq++,
        bus: selected,
        to: n,
      };
      if (!s.started) {
        s.input([c]);
        if (!save.logs!.some((l) => l.endsWith("first dispatch")))
          log("first dispatch");
      } else pending.push(c);
      selected = "";
      hint("Tap an idle bus");
      if (save.haptic) navigator.vibrate?.(12);
    };
  }
  for (const b of s.buses) {
    const el = button("bus" + b.id, "bus");
    el.innerHTML = "<span>▦ " + b.id + "</span>";
    el.ariaLabel = "Bus " + b.id;
    el.onclick = () => {
      if (!save.mute) {
        audio ??= new AudioContext();
        void audio.resume();
      }
      if (b.state !== "idle") {
        hint("Ready at next stop.");
        return;
      }
      selected = selected === b.id ? "" : b.id;
      hint(
        selected
          ? "Bus " + b.id + " · Hold a stop to preview"
          : "Tap an idle bus",
      );
    };
  }
  hint("Tap Bus A at Depot");
  hud();
}
function place(el: HTMLElement, p: number[]) {
  el.style.left = p[0] * 100 + "%";
  el.style.top = p[1] * 100 + "%";
}
function busPos(b: Bus) {
  let [x, y] = pos[b.node];
  if (b.state === "travel") {
    const [u, v] = pos[b.path[0]],
      f = Math.min(1, (s.tick - b.since + acc / 50) / (b.end - b.since));
    return [x + (u - x) * f + (v > y ? 0.014 : -0.014), y + (v - y) * f];
  }
  const stack = s.buses.filter(
    (o) => o.node === b.node && o.state !== "travel",
  );
  const offset = stack.indexOf(b);
  return [
    x + (x > 0.7 ? -0.12 : 0.12) * (offset === 1 ? -1 : 1),
    y + (offset === 2 ? 0.085 : 0),
  ];
}
function hud() {
  const t = Math.ceil(s.level.duration - s.tick / 20);
  $("time").textContent =
    Math.floor(t / 60) + ":" + String(t % 60).padStart(2, "0");
  $("goal").textContent =
    s.delivered +
    " / " +
    (s.level.stars.find((v) => v > s.delivered) ?? s.level.stars[2]);
  $("mute").textContent = save.mute ? "♩×" : "♫";
  const wave = s.level.waves.find((w) => w.time * 20 > s.tick);
  const bridge = s.buses
    .filter(
      (b) =>
        b.path.length &&
        road(b.node, b.path[0]) === "MS" &&
        s.level.oneLane.length,
    )
    .sort(
      (a, b) =>
        Number(b.state === "travel") - Number(a.state === "travel") ||
        a.since - b.since ||
        a.id.localeCompare(b.id),
    );
  $("wave").textContent =
    (wave
      ? "Next wave in " + Math.ceil(wave.time - s.tick / 20) + "s"
      : "Final wave") +
    (bridge.length
      ? " · Bridge " +
        bridge
          .map((b) => b.id + (b.state === "waiting" ? " queued" : " crossing"))
          .join(", ")
      : "");
  for (const n of Object.keys(pos)) {
    const el = $("stop" + n);
    if (!el) continue;
    const riders = s.riders.filter((r) => r.from === n);
    el.lastElementChild!.textContent = Object.keys(names)
      .map((k) => {
        const qty = riders.filter((r) => r.to === k).length;
        return qty ? shapes[k] + " " + names[k] + " ×" + qty : "";
      })
      .filter(Boolean)
      .join(" ");
    const ring = el.firstElementChild as HTMLElement;
    ring.style.outline = riders.length
      ? "3px solid " +
        (riders[0].deadline - s.tick < 100 ? "#cb4a33" : "#dc9b44")
      : "none";
    ring.style.backgroundImage = riders.length
      ? "conic-gradient(#546a59 " +
        ((riders[0].deadline - s.tick) / (20 * s.level.waves[0].patience)) *
          360 +
        "deg,#b15e3d 0)"
      : "";
  }
  for (const b of s.buses) {
    const el = $("bus" + b.id);
    place(el, busPos(b));
    el.classList.toggle("selected", selected === b.id);
    el.classList.toggle("pulse", !s.started && !save.reduced && b.id === "A");
  }
}
class Town extends Phaser.Scene {
  g!: Phaser.GameObjects.Graphics;
  create() {
    this.g = this.add.graphics();
  }
  update(_time: number, dt: number) {
    if (!paused && s.started && !s.done) {
      acc += dt;
      while (acc >= 50 && !s.done) {
        acc -= 50;
        const count = s.events.length;
        s.step(pending);
        pending = [];
        for (const e of s.events.slice(count)) {
          if (e.count) {
            sound();
            if (!save.reduced)
              $("bus" + e.bus).animate(
                [{ translate: "0 -5px" }, { translate: "0 0" }],
                220,
              );
            if (e.type === "delivery") hint("+" + e.count + " delivered");
          }
        }
        if (
          !index &&
          !taught &&
          s.buses[0].node === "M" &&
          s.buses[0].state === "idle"
        ) {
          taught = true;
          hint("3 riders → School.");
        }
      }
    }
    if (s.done && !shown) results();
    hud();
    const g = this.g,
      w = this.scale.width,
      h = this.scale.height;
    g.clear();
    g.fillStyle(0xe9e6cc);
    g.fillRect(0, 0, w, h);
    // Terraced fields and the eastern shore are drawn in map coordinates.
    for (const [cx, cy] of [
      [0.13, 0.18],
      [0.24, 0.72],
      [0.69, 0.51],
      [0.33, 0.06],
      [0.76, 0.91],
    ]) {
      const x = cx * w,
        y = cy * h;
      g.fillStyle(0xd1d9b5);
      g.fillEllipse(x, y, 58, 26);
      for (const dx of [-15, 0, 12]) {
        const ty = y + (dx === 0 ? -7 : 3);
        g.fillStyle(0x9b9473);
        g.fillRect(x + dx - 1, ty, 2, 8);
        g.fillStyle(0xa2b89a);
        g.fillEllipse(x + dx, ty - 4, 13, 19);
        g.fillStyle(0xb5c49f);
        g.fillEllipse(x + dx - 2, ty - 7, 9, 12);
      }
    }
    for (const [cx, cy] of [
      [0.32, 0.3],
      [0.65, 0.18],
      [0.28, 0.58],
      [0.62, 0.72],
      [0.7, 0.34],
      [0.15, 0.9],
    ]) {
      const x = cx * w,
        y = cy * h;
      for (const dx of [-10, 5]) {
        const top = y + (dx < 0 ? 0 : 5);
        g.fillStyle(0xd1c9ad);
        g.fillEllipse(x + dx + 6, top + 9, 19, 6);
        g.fillStyle(0xf3dfba);
        g.fillRect(x + dx, top, 12, 10);
        g.fillStyle(0xc18e69);
        g.fillTriangle(
          x + dx - 2,
          top + 1,
          x + dx + 5,
          top - 6,
          x + dx + 14,
          top + 1,
        );
        g.fillStyle(0xaaac92);
        g.fillRect(x + dx + 4, top + 4, 3, 6);
      }
    }
    g.fillStyle(0xa8cfc3);
    g.fillPoints(
      [
        { x: w * 0.94, y: 0 },
        { x: w, y: 0 },
        { x: w, y: h },
        { x: w * 0.86, y: h },
        { x: w * 0.9, y: h * 0.73 },
        { x: w * 0.96, y: h * 0.44 },
        { x: w * 0.89, y: h * 0.16 },
      ],
      true,
    );
    const b = s.buses.find((o) => o.id === selected),
      p = b && preview ? route(s.level, b.node, preview)?.nodes : undefined;
    for (const e of s.level.roads) {
      const [a, z] = e.split("").map((n) => pos[n]);
      const line = (width: number, color: number) => {
        g.lineStyle(width, color);
        g.lineBetween(a[0] * w, a[1] * h, z[0] * w, z[1] * h);
      };
      line(10, 0xa99e82);
      line(7, 0xfff7db);
      if (s.level.oneLane.includes(e)) {
        g.lineStyle(3, 0xab754f);
        for (let j = 0; j < 10; j += 2) {
          g.lineBetween(
            a[0] * w,
            (a[1] + ((z[1] - a[1]) * j) / 10) * h,
            z[0] * w,
            (a[1] + ((z[1] - a[1]) * (j + 1)) / 10) * h,
          );
        }
      }
      if (p?.some((v, i) => i && road(v, p[i - 1]) === e)) line(4, 0xd97540);
    }
  }
}
document.body.classList.toggle(
  "reduced",
  !!save.reduced ||
    (!("reduced" in save) &&
      matchMedia("(prefers-reduced-motion: reduce)").matches),
);
start(0);
if (!fresh) select();
new Phaser.Game({
  type: Phaser.CANVAS,
  parent: "canvas",
  scale: {
    mode: Phaser.Scale.RESIZE,
    width: $("map").clientWidth,
    height: $("map").clientHeight,
  },
  scene: Town,
  audio: { noAudio: true },
  banner: false,
});
