import { z } from "zod";

export const repoPathSchema = z
  .string()
  .min(1)
  .refine((p) => !p.startsWith("/") && !p.includes(".."), {
    message: "Path must be repository-relative without '..'",
  });

export const criticalitySchema = z.enum(["P0", "P1", "P2"]);

export const testLayersSchema = z.object({
  unit: z.array(repoPathSchema).min(1),
  integration: z.array(repoPathSchema),
  property: z.array(repoPathSchema),
  contract: z.array(repoPathSchema),
  stateMachine: z.array(repoPathSchema),
  security: z.array(repoPathSchema),
  concurrency: z.array(repoPathSchema),
  e2e: z.array(repoPathSchema),
  performance: z.array(repoPathSchema),
});

export const goldenPathSchema = z.object({
  id: z.string().regex(/^GP-\d{2}$/),
  name: z.string().min(3),
  description: z.string().min(10),
  criticality: criticalitySchema,
  ownerModule: repoPathSchema,
  entryPoints: z.array(repoPathSchema).min(1),
  canonicalImplementation: z.array(repoPathSchema).min(1),
  protectedFiles: z.array(repoPathSchema).min(1),
  transitiveDependencies: z.array(repoPathSchema),
  databaseTables: z.array(z.string().min(1)),
  invariants: z.array(z.string().regex(/^INV-\d{2}$/)).min(1),
  specifications: z.array(repoPathSchema),
  tests: testLayersSchema,
  securityRequirements: z.array(z.string().min(3)).min(1),
  performanceBudgets: z.array(z.string().min(1)),
  adrs: z.array(z.string().regex(/^ADR-\d{3}$/)).min(1),
  requiredCiChecks: z.array(z.string().min(1)).min(1),
});

export const nonGoldenExclusionSchema = z.object({
  path: repoPathSchema,
  reason: z.string().min(10),
});

export const goldenPathRegistrySchema = z.object({
  schemaVersion: z.literal(1),
  goldenPaths: z.array(goldenPathSchema).min(1),
  nonCriticalExclusions: z.array(nonGoldenExclusionSchema),
});
export type GoldenPathRegistry = z.infer<typeof goldenPathRegistrySchema>;

export const invariantEnforcementLayerSchema = z.enum([
  "domain",
  "database_constraint",
  "transaction_boundary",
  "static_analysis",
  "ui",
  "formal_spec",
]);

export const businessInvariantSchema = z.object({
  id: z.string().regex(/^INV-\d{2}$/),
  name: z.string().min(3),
  statement: z.string().min(10),
  criticality: criticalitySchema,
  enforcementLayers: z.array(invariantEnforcementLayerSchema).min(1),
  enforcingFiles: z.array(repoPathSchema).min(1),
  applicableGoldenPaths: z.array(z.string().regex(/^GP-\d{2}$/)).min(1),
  positiveTests: z.array(repoPathSchema).min(1),
  negativeTests: z.array(repoPathSchema).min(1),
  adrs: z.array(z.string().regex(/^ADR-\d{3}$/)).min(1),
});

export const invariantRegistrySchema = z.object({
  schemaVersion: z.literal(1),
  invariants: z.array(businessInvariantSchema).min(1),
});
export type InvariantRegistry = z.infer<typeof invariantRegistrySchema>;

export const specMappingEntrySchema = z.object({
  id: z.string().min(3),
  tlaSpec: repoPathSchema,
  validConfig: repoPathSchema,
  defectiveConfig: repoPathSchema,
  expectedDefectiveInvariant: z.string().min(3),
  protectedImplementationFiles: z.array(repoPathSchema).min(1),
  conformanceTests: z.array(repoPathSchema).min(1),
  goldenPaths: z.array(z.string().regex(/^GP-\d{2}$/)).min(1),
  invariants: z.array(z.string().regex(/^INV-\d{2}$/)).min(1),
  assumptionsDoc: repoPathSchema,
});

export const specMappingsSchema = z.object({
  schemaVersion: z.literal(1),
  mappings: z.array(specMappingEntrySchema).min(1),
});
export type SpecMappings = z.infer<typeof specMappingsSchema>;

export const incidentEntrySchema = z.object({
  id: z.string().regex(/^INC-\d{3}$/),
  title: z.string().min(5),
  discoveredDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  severity: criticalitySchema,
  rootCause: z.string().min(10),
  whyMissed: z.string().min(10),
  siblingAudit: z.string().min(10),
  fixedFiles: z.array(repoPathSchema).min(1),
  regressionTestFile: repoPathSchema,
  regressionTestName: z.string().min(3),
  goldenPaths: z.array(z.string().regex(/^GP-\d{2}$/)).min(1),
  invariants: z.array(z.string().regex(/^INV-\d{2}$/)).min(1),
});

export const incidentRegistrySchema = z.object({
  schemaVersion: z.literal(1),
  incidents: z.array(incidentEntrySchema).min(1),
});
export type IncidentRegistry = z.infer<typeof incidentRegistrySchema>;

export const perfBudgetSchema = z.object({
  id: z.string().min(3),
  name: z.string().min(3),
  goldenPath: z.string().regex(/^GP-\d{2}$/),
  metric: z.enum(["latency_ms", "query_count", "bytes", "throughput_ops_sec"]),
  maxAllowed: z.number().positive(),
  baselineMeasured: z.number().nonnegative(),
  testFile: repoPathSchema,
  notes: z.string().min(5),
});

export const perfBudgetsFileSchema = z.object({
  schemaVersion: z.literal(1),
  budgets: z.array(perfBudgetSchema).min(1),
});
export type PerfBudgetsFile = z.infer<typeof perfBudgetsFileSchema>;
