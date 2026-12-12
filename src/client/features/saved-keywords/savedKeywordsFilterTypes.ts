import { maxCpcInUsd, minCpcInUsd, type Money } from "@/client/lib/money";
export type SavedKeywordsFilterValues = {
  include: string;
  exclude: string;
  minVol: string;
  maxVol: string;
  minCpc: string;
  maxCpc: string;
  minKd: string;
  maxKd: string;
};

export const EMPTY_SAVED_KEYWORDS_FILTERS: SavedKeywordsFilterValues = {
  include: "",
  exclude: "",
  minVol: "",
  maxVol: "",
  minCpc: "",
  maxCpc: "",
  minKd: "",
  maxKd: "",
};

export type AppliedSavedKeywordsFilters = {
  includeTerms?: string[];
  excludeTerms?: string[];
  minVolume?: number | null;
  maxVolume?: number | null;
  minCpc?: number | null;
  maxCpc?: number | null;
  minDifficulty?: number | null;
  maxDifficulty?: number | null;
};

function parseTerms(value: string): string[] {
  return value
    .toLowerCase()
    .split(/[,+]/)
    .map((term) => term.trim())
    .filter(Boolean);
}

function clamp(value: number, bounds: { min?: number; max?: number }) {
  if (bounds.min != null && value < bounds.min) return bounds.min;
  if (bounds.max != null && value > bounds.max) return bounds.max;
  return value;
}

function toIntOrUndef(
  value: string,
  bounds: { min?: number; max?: number } = {},
): number | undefined {
  if (!value.trim()) return undefined;
  const n = Number(value);
  if (!Number.isFinite(n)) return undefined;
  return Math.trunc(clamp(n, bounds));
}

function toFloatOrUndef(
  value: string,
  bounds: { min?: number; max?: number } = {},
): number | undefined {
  if (!value.trim()) return undefined;
  const n = Number(value);
  if (!Number.isFinite(n)) return undefined;
  return clamp(n, bounds);
}

/** The filters as the server applies them. CPC bounds are entered in the
 *  user's currency and compiled to US dollars, the currency CPC is stored in. */
export function compileSavedKeywordsFilters(
  values: SavedKeywordsFilterValues,
  money: Money,
): AppliedSavedKeywordsFilters {
  const includeTerms = parseTerms(values.include);
  const excludeTerms = parseTerms(values.exclude);
  const cpcInUsd = (value: string, toUsd: typeof minCpcInUsd) => {
    const amount = toFloatOrUndef(value, { min: 0 });
    return amount == null ? undefined : toUsd(amount, money);
  };
  return {
    includeTerms: includeTerms.length > 0 ? includeTerms : undefined,
    excludeTerms: excludeTerms.length > 0 ? excludeTerms : undefined,
    minVolume: toIntOrUndef(values.minVol, { min: 0 }),
    maxVolume: toIntOrUndef(values.maxVol, { min: 0 }),
    minCpc: cpcInUsd(values.minCpc, minCpcInUsd),
    maxCpc: cpcInUsd(values.maxCpc, maxCpcInUsd),
    minDifficulty: toIntOrUndef(values.minKd, { min: 0, max: 100 }),
    maxDifficulty: toIntOrUndef(values.maxKd, { min: 0, max: 100 }),
  };
}

export function countActiveSavedKeywordsFilters(
  values: SavedKeywordsFilterValues,
): number {
  return Object.values(values).filter((value) => value.trim() !== "").length;
}
