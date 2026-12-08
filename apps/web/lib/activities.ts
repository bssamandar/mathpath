/**
 * Interactive exercises on the learner side (docs/interactive-upgrade.md).
 * Pure helpers for drawing; the server decides what is correct.
 */

export interface Activity {
  revisionId: string;
  ref: string;
  component: string;
  mode: 'explore' | 'answer';
  supported: boolean;
  prompt: string;
  config: Record<string, unknown>;
  unit: string | null;
  done: boolean;
}

export interface Grade {
  correct: boolean | null;
  reason?: 'format' | 'unit';
  triesLeft: number;
}

/** "cm2" is shown as "cm²", "m3" as "m³". */
export function unitLabel(unit: string): string {
  return unit.replace(/2$/, '²').replace(/3$/, '³').replace('degree', '°');
}

/** Positions of the ticks of a number line, from 0 (left) to 1 (right), with their values. */
export function lineTicks(
  min: number,
  max: number,
  ticks: number,
): { at: number; value: number }[] {
  const out: { at: number; value: number }[] = [];
  for (let i = 0; i <= ticks; i += 1) {
    const at = i / ticks;
    out.push({ at, value: Number((min + (max - min) * at).toPrecision(12)) });
  }
  return out;
}

/** The slice outline of one part of a circle, as an SVG path. Part 0 starts at the top. */
export function slicePath(index: number, parts: number, r: number, cx: number, cy: number): string {
  const angle = (i: number) => (i / parts) * 2 * Math.PI - Math.PI / 2;
  const [a0, a1] = [angle(index), angle(index + 1)];
  const p = (a: number) =>
    `${(cx + r * Math.cos(a)).toFixed(2)} ${(cy + r * Math.sin(a)).toFixed(2)}`;
  if (parts === 1)
    return `M ${cx - r} ${cy} a ${r} ${r} 0 1 0 ${2 * r} 0 a ${r} ${r} 0 1 0 ${-2 * r} 0`;
  return `M ${cx} ${cy} L ${p(a0)} A ${r} ${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${p(a1)} Z`;
}

/**
 * Where the triangle's corners go in a 0..100 wide box, keeping the real
 * proportions: base on the bottom, the apex `apexOffset` from the left end
 * (it may lie outside the base for an obtuse triangle).
 */
export function triangleLayout(base: number, height: number, apexOffset: number) {
  const left = Math.min(0, apexOffset);
  const right = Math.max(base, apexOffset);
  const width = right - left;
  const scale = Math.min(240 / width, 150 / height);
  const x0 = 30 + (240 - width * scale) / 2;
  const y0 = 20 + 150; // the base line
  const bx = (v: number) => x0 + (v - left) * scale;
  return {
    scale,
    a: { x: bx(0), y: y0 },
    b: { x: bx(base), y: y0 },
    apex: { x: bx(apexOffset), y: y0 - height * scale },
    foot: { x: bx(apexOffset), y: y0 },
  };
}
