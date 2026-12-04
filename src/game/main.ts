import Phaser from "phaser";
import "./style.css";
import { rescuePositions, rescueRecap, showTransfer, updateQueues } from "./rescue";
import { Rewards, type Reward } from "./rewards";
import { GameAudio } from "./reward-audio";
import tuning from "./effects.json";
import {
  Shift,
  levels,
  rescue,
  names,
  route,
  road,
  type Command,
  type Bus,
  type ShiftEvent,
} from "../sim/engine";
const $ = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const classicPositions: Record<string, number[]> = {
  J: [0.5, 0.085],
  S: [0.5, 0.31],
  M: [0.5, 0.62],
  D: [0.5, 0.85],
  H: [0.18, 0.465],
  P: [0.84, 0.465],
};
let pos = classicPositions;
const RESCUE = -1;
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
  rescueSeen?: boolean;
  rescueBest?: number;
  tutorials?: { rescue?: boolean; firstPickup?: boolean };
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
const firstRescue = !save.rescueSeen;
log("app open");
let index = 0,
  s = new Shift(levels[0]),
  selected = "",
  preview = "",
  pending: Command[] = [],
  seq = 0,
  acc = 0,
  paused = false,
  taught = false,
  shown = false;
let resultDelay = 0;
type Lesson = "off" | "bus" | "destination" | "travel" | "delivered";
let lesson: Lesson = "off";
function tutorialKey() {
  return index === RESCUE ? "rescue" : "firstPickup";
}
function tutorialHoldsClock() {
  return lesson !== "off" && lesson !== "travel";
}
function showLesson(next: Lesson) {
  lesson = next;
  $("tutorial").hidden = next === "off";
  document.body.classList.toggle("learning", next !== "off");
  $("lesson-action").textContent = next === "delivered" ? "Play on" : "Skip";
  tokens.querySelectorAll(".lesson-target").forEach(el => el.classList.remove("lesson-target"));
  if (next === "off") return;
  const bus = s.buses[0];
  let title: string, copy: string;
  const targets: string[] = [];
  switch (next) {
    case "bus":
      title = "Tap Bus A";
      copy = bus.node === "D" ? "Your bus is at Depot. Three riders are waiting at Market." :
        index === RESCUE ? "Two groups are waiting at Market. Select the bus to pick one up." :
        "Bus A is ready at Market. Select it to pick up the waiting riders.";
      targets.push("busA");
      break;
    case "destination":
      if (index === RESCUE) {
        title = "Choose School or Jetty";
        copy = "Each group shows where it’s going and how long it’ll wait. Tap its destination, or hold to preview the trip.";
        targets.push("stopS", "stopJ");
      } else if (bus.node === "D") {
        title = "Tap Market to reach the riders";
        copy = "Your bus can travel empty to pick people up.";
        targets.push("stopM");
      } else {
        title = "Tap School to board the students";
        copy = "Riders board when your chosen stop matches their destination.";
        targets.push("stopS");
      }
      break;
    case "travel":
      title = bus.load ? `${bus.load} aboard for ${names[bus.path.at(-1)!]}` : "Bus A is heading to Market";
      copy = bus.load ? "Watch the delivered count when the bus drops them off." : "When the bus arrives, you’ll choose where to take the riders.";
      break;
    case "delivered":
      title = `${s.delivered} riders delivered!`;
      copy = index === RESCUE ? "Bus A is ready again. Read the queues and choose your next stop before time runs out." :
        "Keep selecting the bus and sending riders to their stop. Reach the delivery target to earn a star.";
      break;
  }
  $("lesson-title").textContent = title;
  $("lesson-copy").textContent = copy;
  for (const id of targets) $(id).classList.add("lesson-target");
}
$("lesson-action").onclick = () => {
  save.tutorials ??= {};
  save.tutorials[tutorialKey()] = true;
  persist();
  showLesson("off");
  if (index === RESCUE && s.buses[0].state === "idle") selected = "A";
  hint(selected ? "Choose a destination" : "Tap an idle bus");
};
const panel = $<HTMLDialogElement>("panel"),
  tokens = $("tokens");
const audio = new GameAudio();
const rewards = new Rewards($<HTMLCanvasElement>("reward-canvas"), $("reward-banner"));
let countedFrom = 0, countStarted = -Infinity;
function reward(kind: Reward, anchor: HTMLElement, label = "") {
  rewards.play(kind, anchor, label, document.body.classList.contains("reduced"));
  if (!save.mute) audio.reward(kind);
}
function toggleSound() {
  save.mute = !save.mute;
  if (save.mute) audio.mute();
  else audio.unlock(false);
  persist();
}
for (const button of document.querySelectorAll<HTMLButtonElement>("#fx-tools [data-effect]")) {
  button.onclick = () => {
    enableAudio();
    const kind = button.dataset.effect as Reward;
    const anchor = $("bus" + s.buses[0].id);
    reward(kind, anchor, { fireworks: "FIREWORKS", confetti: "FULL BUS!", coins: "FARE DELIVERED" }[kind]);
  };
}
$("fx-close").onclick = () => { $("fx-tools").hidden = true; };
function hint(t: string) {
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
    [[rescue.name + (save.rescueBest === undefined ? "" : " · Best " + save.rescueBest), () => start(RESCUE)],
    ...levels.map((l, i): [string, () => void, boolean] => [
      l.name +
        " · " +
        ("★".repeat(save.stars![i]) ||
          (i && !save.stars![i - 1] ? "Locked" : "Open")),
      () => start(i),
      !!i && !save.stars![i - 1],
    ])],
  );
}
function settings() {
  preview = "";
  popup("Shift paused", "", [
    ["Resume", resume],
    ...(index === RESCUE || index === 0
      ? [["Restart with tutorial", () => start(index, true)] as [string, () => void]] : []),
    [
      "Replay",
      () => {
        log("replay " + s.level.name);
        start(index);
      },
    ],
    ["Level select", select],
    ["Preview effects", () => { resume(); $("fx-tools").hidden = false; }],
    [
      "Sound " + (save.mute ? "off" : "on"),
      () => {
        toggleSound();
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
  toggleSound();
  hud();
};
document.addEventListener("visibilitychange", () => {
  if (document.hidden && !paused && !s.done) settings();
});
function results() {
  shown = true;
  if (!save.logs!.some((l) => l.endsWith("first round completed")))
    log("first round completed");
  if (index === RESCUE) {
    const newBest = s.delivered > (save.rescueBest ?? 0);
    save.rescueBest = Math.max(save.rescueBest ?? 0, s.delivered);
    log("rescue complete · delivered " + s.delivered);
    popup("Rush hour complete",
      `${s.delivered} riders delivered · Personal best ${save.rescueBest}\n\n${rescueRecap(s)}`,
      [["Retry this shift", () => { log("rescue retry"); start(RESCUE); }], ["Choose a shift", select]]);
    if (newBest) reward("fireworks", $("goal"));
    return;
  }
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
  if (s.stars === 3) reward("fireworks", $("goal"));
}
function enableAudio() {
  audio.unlock(!!save.mute);
}
function button(id: string, cls: string) {
  const b = document.createElement("button");
  b.className = "token " + cls;
  b.id = id;
  tokens.append(b);
  return b;
}
function start(i: number, replayTutorial = false) {
  resume();
  index = i;
  const isRescue = i === RESCUE;
  s = new Shift(isRescue ? rescue : levels[i]);
  pos = isRescue ? rescuePositions : classicPositions;
  document.body.classList.toggle("rescue", isRescue);
  const guide = (isRescue || i === 0) && (replayTutorial || !save.tutorials?.[tutorialKey()]);
  selected = isRescue && !guide ? "A" : "";
  preview = "";
  resultDelay = 0;
  countStarted = -Infinity;
  $("fx-tools").hidden = true;
  pending = [];
  seq = 0;
  taught = shown = false;
  tokens.replaceChildren();
  $("level").textContent = isRescue ? "RUSH-HOUR RESCUE" : "SHIFT 0" + (i + 1) + " / 03";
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
    const canChoose = () => lesson === "off" ||
      (lesson === "destination" && el.classList.contains("lesson-target"));
    el.onpointerdown = (e) => {
      if (!canChoose()) return;
      const b = s.buses.find((o) => o.id === selected);
      if (!b) return;
      el.setPointerCapture(e.pointerId);
      const p = route(s.level, b.node, n);
      if (!p || !p.cost) return;
      enableAudio();
      preview = n;
      const bridge = p.nodes.some(
        (v, i) => i && s.level.oneLane.includes(road(v, p.nodes[i - 1], s.level)),
      );
      hint(
        p.nodes.map((v) => names[v]).join(" → ") +
          " · " +
          p.cost +
          "s" +
          (bridge ? " · One lane · queued buses go first." : ""),
      );
      if (lesson === "destination")
        $("lesson-copy").textContent = `${names[b.node]} → ${names[n]} · ${p.cost}s. Release here to dispatch, or slide away to cancel.`;
    };
    el.onpointercancel = () => {
      preview = "";
      if (lesson === "destination") showLesson(lesson);
      hint("Choose a destination");
    };
    const dispatch = () => {
      if (!canChoose() || !selected || s.buses.find(b => b.id === selected)?.node === n) return;
      const c = {
        tick: s.started ? s.tick + 1 : 0,
        seq: seq++,
        bus: selected,
        to: n,
      };
      if (!s.started) {
        s.input([c]);
        if (isRescue) {
          save.rescueSeen = true;
          log("rescue opening · " + names[n]);
        }
        s.events.forEach(feedback);
        if (!save.logs!.some((l) => l.endsWith("first dispatch")))
          log("first dispatch");
      } else pending.push(c);
      selected = "";
      if (!isRescue) hint("Tap an idle bus");
      if (save.haptic) navigator.vibrate?.(12);
    };
    el.onpointerup = (e) => {
      const target = preview;
      preview = "";
      if (target !== n) return;
      if (el.contains(document.elementFromPoint(e.clientX, e.clientY))) dispatch();
      else {
        hint("Choose a destination");
        if (lesson === "destination") showLesson(lesson);
      }
    };
    el.onclick = e => {
      if (e.detail === 0) { enableAudio(); dispatch(); }
    };
  }
  for (const b of s.buses) {
    const el = button("bus" + b.id, "bus");
    el.innerHTML = isRescue
      ? '<span class="vehicle"><strong>BUS ' + b.id + '</strong><em class="seats">○○○○</em></span>'
      : "<span>▦ " + b.id + "</span>";
    el.ariaLabel = "Bus " + b.id;
    el.onclick = () => {
      if (lesson !== "off" && lesson !== "bus" && lesson !== "destination") return;
      enableAudio();
      if (b.state !== "idle") {
        hint("Ready at next stop.");
        return;
      }
      selected = selected === b.id && !isRescue && lesson === "off" ? "" : b.id;
      if (lesson === "bus") showLesson("destination");
      hint(
        selected
          ? "Bus " + b.id + " · Hold a stop to preview"
          : "Tap an idle bus",
      );
    };
  }
  hint(isRescue ? "Bus A is at Market. Tap School or Jetty to board that group." : "Tap Bus A at Depot");
  showLesson(guide ? "bus" : "off");
  rewards.reset();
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
  if (index === RESCUE) return [x, y - 0.10];
  return [
    x + (x > 0.7 ? -0.12 : 0.12) * (offset === 1 ? -1 : 1),
    y + (offset === 2 ? 0.085 : 0),
  ];
}
function hud() {
  const t = Math.ceil(s.level.duration - s.tick / 20);
  $("time").textContent =
    Math.floor(t / 60) + ":" + String(t % 60).padStart(2, "0");
  const countProgress = Math.min(1, (performance.now() - countStarted) / tuning.countUpMs);
  const displayed = countProgress === 1 ? s.delivered :
    Math.round(countedFrom + (s.delivered - countedFrom) * countProgress);
  $("goal").textContent = index === RESCUE ? String(displayed) :
    displayed +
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
      ? (wave.label ? wave.label + " at " + names[wave.origin] + " in " : "Next wave in ") + Math.ceil(wave.time - s.tick / 20) + "s"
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
    if (index === RESCUE) {
      updateQueues(s, n, el.lastElementChild as HTMLElement);
      el.classList.toggle("available", !!selected && s.buses[0].node !== n);
    } else el.lastElementChild!.textContent = Object.keys(names)
      .map((k) => {
        const qty = riders.filter((r) => r.to === k).length;
        return qty ? shapes[k] + " " + names[k] + " ×" + qty : "";
      })
      .filter(Boolean)
      .join(" ");
    const ring = el.firstElementChild as HTMLElement;
    const first = riders.reduce<typeof riders[number] | undefined>((soonest, r) =>
      !soonest || r.deadline < soonest.deadline ? r : soonest, undefined);
    ring.style.outline = first
      ? "3px solid " +
        (first.deadline - s.tick < 100 ? "#cb4a33" : "#dc9b44")
      : "none";
    ring.style.backgroundImage = first
      ? "conic-gradient(#546a59 " +
        ((first.deadline - s.tick) / (20 * s.level.waves[first.group ?? 0].patience)) *
          360 +
        "deg,#b15e3d 0)"
      : "";
  }
  for (const b of s.buses) {
    const el = $("bus" + b.id);
    place(el, busPos(b));
    if (index === RESCUE) {
      const seats = el.querySelector(".seats")!;
      const fill = "●".repeat(b.load) + "○".repeat(s.level.capacity - b.load);
      if (seats.textContent !== fill) {
        seats.textContent = fill;
        el.ariaLabel = `Bus ${b.id}, ${b.load} of ${s.level.capacity} seats occupied`;
      }
    }
    el.classList.toggle("selected", selected === b.id);
    el.classList.toggle("pulse", index !== RESCUE && !s.started && !save.reduced && b.id === "A");
  }
}
function feedback(e: ShiftEvent) {
  if (e.type === "expired") return;
  if (lesson !== "off" && e.type === "dispatch") showLesson("travel");
  if (lesson === "travel" && e.type === "delivery") {
    acc = 0;
    showLesson(e.count ? "delivered" : "bus");
  }
  const reduced = document.body.classList.contains("reduced");
  const full = e.type === "dispatch" && e.count === s.level.capacity;
  if (full) reward("confetti", $("bus" + e.bus), "FULL BUS!");
  if (e.type === "delivery" && e.count) {
    countedFrom = s.delivered - e.count;
    countStarted = reduced ? -Infinity : performance.now();
    reward("coins", $("stop" + e.stop));
  }
  if (index === RESCUE) {
    const spare = e.type === "dispatch" && e.boarded.length
      ? Math.min(...e.boarded.map(g => g.spareTicks)) : Infinity;
    if (e.count) {
      if (!save.mute && e.type === "dispatch" && !full) audio.pickup(spare <= 40);
      showTransfer(e, $("stop" + e.stop), reduced);
    }
    if (e.type === "dispatch") {
      hint((e.count ? e.count + " aboard" : "Empty bus") +
        (spare <= 40 ? " · " + Math.ceil(spare / 20) + "s to spare" : "") + " → " + names[e.to]);
    } else {
      if (s.buses[0].state === "idle") selected = e.bus;
      hint((e.count ? "+" + e.count + " delivered at " : "Bus ready at ") +
        names[e.stop] + ". Tap the next stop.");
    }
  } else if (e.count) {
    if (!save.mute && e.type === "dispatch" && !full) audio.pickup(false);
    if (!reduced) $("bus" + e.bus).animate([{ translate: "0 -5px" }, { translate: "0 0" }], 220);
    if (e.type === "delivery") hint("+" + e.count + " delivered");
  }
}
class Town extends Phaser.Scene {
  g!: Phaser.GameObjects.Graphics;
  private lastDrawing = "";
  create() {
    this.g = this.add.graphics();
  }
  update(_time: number, dt: number) {
    if (!paused && s.started && !s.done && (!tutorialHoldsClock() || pending.length)) {
      acc += dt;
      while (acc >= 50 && !s.done && (!tutorialHoldsClock() || pending.length)) {
        acc -= 50;
        const count = s.events.length;
        s.step(pending);
        pending = [];
        s.events.slice(count).forEach(feedback);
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
    if (s.done && !shown && !paused) {
      resultDelay += dt;
      if (index !== RESCUE || resultDelay >= 950) results();
    }
    hud();
    rewards.draw(this.game.loop.rawDelta);
    const g = this.g,
      w = this.scale.width,
      h = this.scale.height;
    const drawKey = [index, w, h, selected, preview].join("|");
    if (drawKey === this.lastDrawing) return;
    this.lastDrawing = drawKey;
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
      if (p?.some((v, i) => i && road(v, p[i - 1], s.level) === e)) line(4, 0xd97540);
    }
  }
}
document.body.classList.toggle(
  "reduced",
  !!save.reduced ||
    (!("reduced" in save) &&
      matchMedia("(prefers-reduced-motion: reduce)").matches),
);
start(RESCUE);
if (!firstRescue && save.tutorials?.rescue) select();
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
