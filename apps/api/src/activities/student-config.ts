/**
 * The config a learner's browser receives for an exercise they answer.
 *
 * The stored config is the author's: it may hold the very value the learner
 * is asked for (the assembled number of a place value table, the marked point
 * of a number line, the angle to measure, the liquid level to read). The
 * picture needs only what is shown, so in `answer` mode these fields are
 * replaced by what the drawing needs: the digits in their places, the
 * marker's position along the line, the direction of the ray, the level as a
 * share of the vessel. Values a learner can work out from what is shown are
 * the task, not a leak; a field that simply holds the answer is.
 *
 * Sorting, matching and construction configs are reduced in `learnerView`
 * (grading.ts). Explore exercises are shown as authored: nothing is asked.
 * The Studio preview goes through the same view, so authors see what
 * learners get. Grading always uses the stored config on the server.
 */

/** Digits of a whole number with their place (0 = units), largest place first, zeros kept. */
export function placeDigits(n: number): { place: number; digit: number }[] {
  const digits = String(Math.trunc(Math.abs(n))).split('');
  return digits.map((d, i) => ({ place: digits.length - 1 - i, digit: Number(d) }));
}

const round = (v: number) => Math.round(v * 1e6) / 1e6;

export function studentConfig(
  component: string,
  mode: string,
  config: Record<string, unknown>,
): Record<string, unknown> {
  if (mode !== 'answer') return config;
  switch (component) {
    case 'place_value': {
      const { number, ...rest } = config;
      return { ...rest, places: placeDigits(Number(number)) };
    }
    case 'number_line': {
      const { target, ...rest } = config;
      if (target === undefined) return rest;
      const [min, max] = [Number(config.min), Number(config.max)];
      return { ...rest, targetAt: round((Number(target) - min) / (max - min)) };
    }
    case 'angle_explorer':
    case 'protractor': {
      const { angle, ...rest } = config;
      const rad = (Number(angle) * Math.PI) / 180;
      // The measure is never written in answer mode, so it is not sent either.
      return { ...rest, showMeasure: false, ray: [round(Math.cos(rad)), round(Math.sin(rad))] };
    }
    case 'liquid_volume': {
      const { filled, ...rest } = config;
      return { ...rest, level: round(Number(filled) / Number(config.capacity)) };
    }
    default:
      return config;
  }
}
