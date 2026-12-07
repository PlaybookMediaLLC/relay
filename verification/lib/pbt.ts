/**
 * Deterministic, zero-dependency property-based testing & fuzzing harness.
 *
 * Uses a Mulberry32 PRNG with explicit seeds so every failing case is 100%
 * reproducible in CI and local runs, and includes basic shrinking to report
 * minimal counterexamples.
 */

export interface Prng {
  next(): number;
  int(min: number, max: number): number;
  bool(probabilityTrue?: number): boolean;
  pick<T>(items: readonly T[]): T;
}

export function createPrng(seed: number): Prng {
  let state = seed >>> 0;
  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int(min: number, max: number): number {
      if (max <= min) return min;
      return min + Math.floor(next() * (max - min + 1));
    },
    bool(probabilityTrue = 0.5): boolean {
      return next() < probabilityTrue;
    },
    pick<T>(items: readonly T[]): T {
      const idx = Math.min(items.length - 1, Math.floor(next() * items.length));
      const item = items[idx];
      if (item === undefined) {
        throw new Error("Cannot pick from empty array");
      }
      return item;
    },
  };
}

export interface Arbitrary<T> {
  generate(rng: Prng): T;
  shrink?: (value: T) => readonly T[];
}

export function arbInt(min: number, max: number): Arbitrary<number> {
  return {
    generate: (rng) => rng.int(min, max),
    shrink: (value) => {
      const candidates: number[] = [];
      if (min <= 0 && max >= 0 && value !== 0) candidates.push(0);
      if (value > min) candidates.push(min);
      const mid = Math.trunc((value + min) / 2);
      if (mid !== value && mid >= min && mid <= max) candidates.push(mid);
      return candidates;
    },
  };
}

export function arbFloat(min: number, max: number): Arbitrary<number> {
  return {
    generate: (rng) => min + rng.next() * (max - min),
    shrink: (value) => {
      const rounded = Math.round(value * 100) / 100;
      const out: number[] = [];
      if (min <= 0 && max >= 0 && value !== 0) out.push(0);
      if (rounded !== value && rounded >= min && rounded <= max) {
        out.push(rounded);
      }
      return out;
    },
  };
}

export function arbOneOf<T>(values: readonly T[]): Arbitrary<T> {
  return {
    generate: (rng) => rng.pick(values),
  };
}

const ASCII_ALPHABET =
  "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_.~:/?#[]@!$&'()*+,;=% ";

const UNICODE_SAMPLES = [
  "",
  " ",
  "café",
  "日本語テスト",
  "🚀🔥",
  "null",
  "undefined",
  "../etc/passwd",
  "<script>alert(1)</script>",
  "'; DROP TABLE projects; --",
  "\u0000\u202e\ufeff",
] as const;

export function arbString(maxLength = 40): Arbitrary<string> {
  return {
    generate: (rng) => {
      if (rng.bool(0.15)) {
        return rng.pick(UNICODE_SAMPLES);
      }
      const len = rng.int(0, maxLength);
      let out = "";
      for (let i = 0; i < len; i++) {
        out += ASCII_ALPHABET[rng.int(0, ASCII_ALPHABET.length - 1)] ?? "a";
      }
      return out;
    },
    shrink: (value) => {
      if (value.length === 0) return [];
      return ["", value.slice(0, Math.floor(value.length / 2))];
    },
  };
}

export function arbArray<T>(
  element: Arbitrary<T>,
  minLength = 0,
  maxLength = 15,
): Arbitrary<readonly T[]> {
  return {
    generate: (rng) => {
      const len = rng.int(minLength, maxLength);
      const out: T[] = [];
      for (let i = 0; i < len; i++) {
        out.push(element.generate(rng));
      }
      return out;
    },
    shrink: (value) => {
      if (value.length <= minLength) return [];
      const half = Math.max(minLength, Math.floor(value.length / 2));
      return [value.slice(0, half), value.slice(1)];
    },
  };
}

export function arbPair<A, B>(
  first: Arbitrary<A>,
  second: Arbitrary<B>,
): Arbitrary<readonly [A, B]> {
  return {
    generate: (rng) => [first.generate(rng), second.generate(rng)] as const,
  };
}

export interface PropertyOptions {
  readonly runs?: number;
  readonly seed?: number;
}

export function assertProperty<T>(
  name: string,
  arbitrary: Arbitrary<T>,
  predicate: (value: T) => void,
  options: PropertyOptions = {},
): void {
  const runs = options.runs ?? 250;
  const seed = options.seed ?? 0x51a7c0de;
  const rng = createPrng(seed);

  for (let run = 0; run < runs; run++) {
    const sample = arbitrary.generate(rng);
    try {
      predicate(sample);
    } catch (error) {
      const minimal = shrinkFailure(arbitrary, sample, predicate);
      const detail = error instanceof Error ? error.message : String(error);
      throw new Error(
        `Property "${name}" failed on run ${run + 1}/${runs} (seed=${seed}). ` +
          `Minimal counterexample: ${JSON.stringify(minimal)}. Error: ${detail}`,
        { cause: error },
      );
    }
  }
}

function shrinkFailure<T>(
  arbitrary: Arbitrary<T>,
  initial: T,
  predicate: (value: T) => void,
): T {
  if (!arbitrary.shrink) return initial;
  let current = initial;
  for (let depth = 0; depth < 8; depth++) {
    let shrunk = false;
    for (const candidate of arbitrary.shrink(current)) {
      try {
        predicate(candidate);
      } catch {
        current = candidate;
        shrunk = true;
        break;
      }
    }
    if (!shrunk) break;
  }
  return current;
}
