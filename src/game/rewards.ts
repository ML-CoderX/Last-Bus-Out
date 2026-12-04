import tuning from "./effects.json";

export type Reward = "fireworks" | "confetti" | "coins";
const TAU = Math.PI * 2;
const paper = ["#ff475c", "#ef9d0c", "#008f83", "#944faf", "#f36b29", "#2480c6"];
const blooms = [["#fd4389", "#ffae31"], ["#008d89", "#22bec0"], ["#ca4490", "#eb572b"]];

function newParticle() {
  return { kind: "coins" as Reward, age: 0, life: 0, x: 0, y: 0, dx: 0, dy: 0,
    bend: 0, size: 0, spin: 0, angle: 0, color: "", variant: 0 };
}
type Particle = ReturnType<typeof newParticle>;

// Draw the stamped fare token once, then spin it by changing its projected width.
function mintCoin() {
  const stamp = document.createElement("canvas");
  stamp.width = stamp.height = 64;
  const ctx = stamp.getContext("2d")!;
  ctx.translate(32, 32);
  for (const [radius, color] of [[30, "#854211"], [27, "#ffb92d"], [23, "#fff09a"], [20, "#e99524"]] as const) {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(0, 0, radius, 0, TAU); ctx.fill();
  }
  ctx.fillStyle = "#fff5b4";
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const angle = i * Math.PI / 5 - Math.PI / 2;
    const radius = i % 2 ? 7 : 15;
    ctx.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
  }
  ctx.closePath(); ctx.fill();
  return stamp;
}

export class Rewards {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly pool = Array.from({ length: tuning.poolSize }, newParticle);
  private readonly coin = mintCoin();
  private readonly observer: ResizeObserver;
  private boundsDirty = true;
  private masks: DOMRect[] = [];
  private bounds = new DOMRect();
  private map = new DOMRect();
  private goal = new DOMRect();
  private active = 0;
  private bannerUntil = 0;
  private frameMs = 16.7;

  constructor(private canvas: HTMLCanvasElement, private banner: HTMLElement) {
    this.ctx = canvas.getContext("2d")!;
    this.observer = new ResizeObserver(() => { this.boundsDirty = true; });
  }

  reset() {
    this.active = 0;
    this.banner.hidden = true;
    this.ctx.clearRect(0, 0, this.bounds.width, this.bounds.height);
    this.boundsDirty = true;
    this.observer.disconnect();
    for (const el of document.querySelectorAll("#map, #goal, .ticket, main, .stop, .queue"))
      this.observer.observe(el);
  }

  private measure() {
    this.bounds = this.canvas.getBoundingClientRect();
    const local = (el: Element) => {
      const r = el.getBoundingClientRect();
      return new DOMRect(r.left - this.bounds.left, r.top - this.bounds.top, r.width, r.height);
    };
    this.map = local(document.getElementById("map")!);
    this.goal = local(document.getElementById("goal")!);
    this.masks = Array.from(document.querySelectorAll(".stop, .queue, header, h1, .stats, footer"), local)
      .filter(r => r.width && r.height);
    const ratio = Math.min(devicePixelRatio, tuning.maxPixelRatio);
    const width = Math.round(this.bounds.width * ratio), height = Math.round(this.bounds.height * ratio);
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width; this.canvas.height = height;
    }
    this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.boundsDirty = false;
  }

  private emit(kind: Reward, delay: number, life: number, x: number, y: number) {
    if (this.active >= this.pool.length) return;
    const p = this.pool[this.active++];
    p.kind = kind; p.age = -delay; p.life = life; p.x = x; p.y = y;
    p.spin = Math.random(); p.angle = Math.random() * TAU;
    return p;
  }

  play(kind: Reward, anchor: Element, label: string, reduced: boolean) {
    this.measure();
    const r = anchor.getBoundingClientRect();
    const x = r.left + r.width / 2 - this.bounds.left;
    const y = r.top + r.height / 2 - this.bounds.top;
    if (label) {
      this.banner.textContent = label;
      this.banner.hidden = false;
      this.bannerUntil = performance.now() + tuning.bannerMs;
    }
    if (reduced) return;
    const quality = this.frameMs > tuning.frameBudgetMs ? tuning.lowQuality : 1;
    if (kind === "fireworks") {
      const celebrating = document.querySelector("dialog[open]") !== null;
      const layout = celebrating
        ? [[0.78, 0.08, 1], [0.18, 0.86, 0.9], [0.82, 0.91, 0.72]]
        : [[0.70, 0.36, 1], [0.32, 0.46, 0.78], [0.80, 0.63, 0.64]];
      const count = Math.round(tuning.fireworks.spokes * quality);
      for (const [shell, [u, v, scale]] of layout.entries()) {
        const cx = this.map.x + u * this.map.width, cy = this.map.y + v * this.map.height;
        for (let i = 0; i < count; i++) {
          const p = this.emit(kind, shell * 0.19, tuning.fireworks.duration, cx, cy);
          if (!p) break;
          const angle = TAU * i / count + shell * 0.8;
          const radius = tuning.fireworks.radius * scale * (i % 3 ? 1 : 0.65) * (0.88 + p.spin * 0.23);
          p.dx = Math.cos(angle) * radius; p.dy = Math.sin(angle) * radius;
          p.color = blooms[shell][i % 2]; p.size = 1.8 + p.spin;
        }
      }
    } else if (kind === "confetti") {
      const count = Math.round(tuning.confetti.pieces * quality);
      for (let i = 0; i < count; i++) {
        const p = this.emit(kind, (i % 4) * 0.018, tuning.confetti.duration, x, y);
        if (!p) break;
        const fan = (i / count - 0.5) * 2.45;
        p.dx = Math.sin(fan) * tuning.confetti.spread * (0.75 + p.spin * 0.65);
        p.dy = -Math.cos(fan) * tuning.confetti.spread * (1.0 + Math.random() * 0.55);
        p.color = paper[i % paper.length]; p.variant = i % 5; p.size = 3 + p.spin * 2.2;
      }
    } else {
      const count = Math.max(2, Math.round(tuning.coins.pieces * quality));
      for (let i = 0; i < count; i++) {
        const p = this.emit(kind, i * 0.067, tuning.coins.duration, x, y);
        if (!p) break;
        p.dx = this.goal.x + this.goal.width / 2 - x;
        p.dy = this.goal.bottom - y;
        p.bend = (x < this.map.width / 2 ? 1 : -1) * (46 + p.spin * 28);
        p.size = tuning.coins.radius * (0.9 + p.spin * 0.25);
      }
    }
  }

  draw(dt: number) {
    if (dt > 0) this.frameMs += (Math.min(dt, 80) - this.frameMs) * 0.055;
    if (!this.banner.hidden && performance.now() >= this.bannerUntil) this.banner.hidden = true;
    if (!this.active) return;
    if (this.boundsDirty) this.measure();
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.bounds.width, this.bounds.height);
    for (let i = this.active - 1; i >= 0; i--) {
      const p = this.pool[i];
      p.age += dt / 1000;
      if (p.age >= p.life) {
        this.pool[i] = this.pool[--this.active]; this.pool[this.active] = p;
        continue;
      }
      if (p.age < 0) continue;
      const t = p.age / p.life;
      ctx.globalAlpha = Math.min(1, p.age * 20, (1 - t) * 4);
      if (p.kind === "fireworks") this.spark(p, t);
      else if (p.kind === "confetti") this.paper(p, t);
      else this.fare(p, t);
    }
    ctx.globalAlpha = 1;
    for (const r of this.masks) ctx.clearRect(r.x - 3, r.y - 3, r.width + 6, r.height + 6);
  }

  private spark(p: Particle, t: number) {
    const ctx = this.ctx;
    const reach = 1 - (1 - t) ** 3;
    const tail = Math.max(0, reach - (0.21 + p.spin * 0.18) * (1 - t));
    const fall = 35 * t * t;
    const x = p.x + p.dx * reach, y = p.y + p.dy * reach + fall;
    ctx.strokeStyle = p.color; ctx.lineWidth = p.size; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(p.x + p.dx * tail, p.y + p.dy * tail + fall * 0.66);
    ctx.lineTo(x, y); ctx.stroke();
    ctx.fillStyle = "#ffffcc";
    ctx.beginPath(); ctx.arc(x, y, p.size * 0.75, 0, TAU); ctx.fill();
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x + p.dx * tail * 0.8, p.y + p.dy * tail * 0.8 + fall * 0.5, 2, 2);
  }

  private paper(p: Particle, t: number) {
    const ctx = this.ctx;
    const reach = 1 - (1 - t) ** 2;
    const x = p.x + p.dx * reach + Math.sin(t * 5 + p.angle) * 6;
    const y = p.y + p.dy * reach * 2 + 222 * t * t;
    ctx.save(); ctx.translate(x, y); ctx.rotate(p.angle + t * (3 + p.spin * 5));
    ctx.scale(0.35 + Math.abs(Math.cos(p.angle + t * 5)) * 0.65, 1);
    ctx.fillStyle = p.color; ctx.strokeStyle = p.color;
    if (p.variant === 0) {
      ctx.lineWidth = 2.8; ctx.beginPath(); ctx.moveTo(-4, -8);
      ctx.bezierCurveTo(9, -5, -9, 4, 4, 8); ctx.stroke();
    } else {
      ctx.fillRect(-p.size / 2, -p.size, p.size, p.size * 2);
    }
    ctx.restore();
  }

  private fare(p: Particle, t: number) {
    const ctx = this.ctx;
    const arc = 4 * t * (1 - t);
    const x = p.x + p.dx * t + p.bend * arc, y = p.y + p.dy * t - arc * 36;
    const w = p.size * (0.45 + 0.55 * Math.abs(Math.cos(t * 5 + p.angle)));
    ctx.drawImage(this.coin, x - w, y - p.size, w * 2, p.size * 2);
    ctx.fillStyle = "#ce8a17"; ctx.fillRect(x - 2, y + p.size + 4, 3, 3);
  }
}
