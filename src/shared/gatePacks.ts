// Zero-dependency leaf module so DB schemas can reference GATE_PACKS without
// pulling releaseGate.ts -> path-pattern.ts -> re2js (~296 KB) into Worker startup.
export const GATE_PACKS = [
  "seo",
  "accessibility",
  "links",
  "security",
  "performance",
] as const;

export type GatePack = (typeof GATE_PACKS)[number];
