export function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

export function easeOutCubic(t: number): number {
  const c = clamp(t, 0, 1);
  return 1 - (1 - c) ** 3;
}

export function easeOutExpo(t: number): number {
  const c = clamp(t, 0, 1);
  return c === 1 ? 1 : 1 - 2 ** (-10 * c);
}

export function easeInOutCubic(t: number): number {
  const c = clamp(t, 0, 1);
  return c < 0.5 ? 4 * c * c * c : 1 - (-2 * c + 2) ** 3 / 2;
}

export function easeOutBack(t: number): number {
  const c = clamp(t, 0, 1);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * (c - 1) ** 3 + c1 * (c - 1) ** 2;
}

export interface SpringOptions {
  frame: number;
  fps: number;
  delayFrames?: number;
  damping?: number;
  stiffness?: number;
  mass?: number;
}

/**
 * Closed-form damped harmonic spring solver (0 -> 1) matching Remotion-style spring curves.
 */
export function spring(opts: SpringOptions): number {
  const elapsedFrames = opts.frame - (opts.delayFrames ?? 0);
  if (elapsedFrames <= 0) return 0;

  const t = elapsedFrames / Math.max(1, opts.fps);
  const m = opts.mass ?? 1;
  const k = opts.stiffness ?? 170;
  const c = opts.damping ?? 20;

  const w0 = Math.sqrt(k / m);
  const zeta = c / (2 * Math.sqrt(k * m));

  if (zeta < 1) {
    const wd = w0 * Math.sqrt(1 - zeta * zeta);
    const envelope = Math.exp(-zeta * w0 * t);
    const val = 1 - envelope * (Math.cos(wd * t) + ((zeta * w0) / wd) * Math.sin(wd * t));
    return Math.abs(1 - val) < 0.001 && t > 0.5 ? 1 : val;
  }

  if (Math.abs(zeta - 1) < 1e-4) {
    const envelope = Math.exp(-w0 * t);
    return 1 - envelope * (1 + w0 * t);
  }

  const s1 = -w0 * (zeta - Math.sqrt(zeta * zeta - 1));
  const s2 = -w0 * (zeta + Math.sqrt(zeta * zeta - 1));
  const a = s2 / (s2 - s1);
  const b = -s1 / (s2 - s1);
  return 1 - (a * Math.exp(s1 * t) + b * Math.exp(s2 * t));
}

export function interpolate(
  frame: number,
  inputRange: [number, number],
  outputRange: [number, number],
  easing?: (t: number) => number,
): number {
  const [inStart, inEnd] = inputRange;
  const [outStart, outEnd] = outputRange;
  if (inEnd === inStart) return outEnd;
  const rawT = clamp((frame - inStart) / (inEnd - inStart), 0, 1);
  const t = easing ? easing(rawT) : rawT;
  return outStart + (outEnd - outStart) * t;
}
