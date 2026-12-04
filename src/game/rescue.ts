import { names, type Shift, type ShiftEvent } from "../sim/engine";

export const rescuePositions: Record<string, number[]> = {
  S: [0.26, 0.23], J: [0.76, 0.23], M: [0.49, 0.67],
};

export function updateQueues(shift: Shift, node: string, queue: HTMLElement) {
  const lines: string[] = [];
  for (const [group, wave] of shift.level.waves.entries()) {
    if (wave.origin !== node) continue;
    const waiting = shift.riders.filter(r => r.group === group);
    if (!waiting.length) continue;
    const remaining = Math.ceil((waiting[0].deadline - shift.tick) / 20);
    lines.push(`${waiting.length} ${wave.label!.toLowerCase()} → ${names[wave.destination]} · ${remaining}s`);
  }
  const text = lines.join("\n");
  if (queue.textContent !== text) queue.textContent = text;
}

export function rescueRecap(shift: Shift) {
  const missed = shift.events.find(e => e.type === "expired");
  if (missed?.type === "expired")
    return `${missed.count} left ${names[missed.stop]} while Bus ${missed.bus} was ${missed.busLocation}.`;
  const boarded = shift.events.flatMap(e => e.type === "dispatch"
    ? e.boarded.map(group => ({ ...group, bus: e.bus, stop: e.stop })) : []);
  boarded.sort((a, b) => a.spareTicks - b.spareTicks);
  const closest = boarded[0];
  return closest
    ? `At ${names[closest.stop]}, Bus ${closest.bus} picked up ${closest.count} with ${Math.ceil(closest.spareTicks / 20)}s to spare.`
    : "The shift ended before the first pickup.";
}

export function showTransfer(event: ShiftEvent, stop: HTMLElement, reduced: boolean) {
  if (event.type === "expired" || !event.count) return;
  const layer = document.createElement("span");
  layer.className = "transfer " + event.type;
  layer.setAttribute("aria-hidden", "true");
  const label = document.createElement("b");
  label.textContent = event.type === "delivery" ? `+${event.count} delivered` : `${event.count} aboard`;
  layer.append(label);
  if (!reduced) {
    for (let i = 0; i < event.count; i++) {
      const rider = document.createElement("i");
      rider.style.setProperty("--i", String(i));
      layer.append(rider);
    }
  }
  // The overlay is a sibling so it cannot change the stop's touch target.
  const position = rescuePositions[event.stop];
  layer.style.left = position[0] * 100 + "%";
  layer.style.top = position[1] * 100 + "%";
  stop.parentElement!.append(layer);
  window.setTimeout(() => layer.remove(), 950);
}
