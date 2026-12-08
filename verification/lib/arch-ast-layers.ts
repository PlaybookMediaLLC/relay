import path from "node:path";
import type { ArchitectureViolation } from "../enforce-architecture";
import type { AstImport } from "../dependency-graph";

const LEGACY_DIRECT_DB_SERVER_FUNCTIONS = new Set([
  "src/serverFunctions/onboarding.ts",
]);

/**
 * Resolves `@/` and relative `./` / `../` specifiers into normalized
 * repo-relative paths so relative imports cannot bypass layer boundaries.
 */
export function normalizeImportSpec(fromFile: string, spec: string): string {
  if (spec.startsWith("@/")) {
    const prefix = fromFile.startsWith("web/") ? "web/src/" : "src/";
    return `${prefix}${spec.slice(2)}`;
  }
  if (spec.startsWith(".")) {
    const dir = path.posix.dirname(fromFile);
    return path.posix.normalize(path.posix.join(dir, spec));
  }
  return spec;
}

function isForbiddenForShared(norm: string): boolean {
  return (
    norm === "src/db" ||
    norm.startsWith("src/db/") ||
    norm === "src/server" ||
    norm.startsWith("src/server/") ||
    norm === "src/serverFunctions" ||
    norm.startsWith("src/serverFunctions/") ||
    norm === "src/client" ||
    norm.startsWith("src/client/") ||
    norm.startsWith("web/") ||
    norm.includes("/web/") ||
    norm.startsWith("vendor/elmo") ||
    norm.includes("/vendor/elmo")
  );
}

export function checkAstLayerBoundaries(
  file: string,
  imports: readonly AstImport[],
): ArchitectureViolation[] {
  const violations: ArchitectureViolation[] = [];

  for (const imp of imports) {
    const norm = normalizeImportSpec(file, imp.spec);

    if (file.startsWith("src/shared/") && isForbiddenForShared(norm)) {
      violations.push({
        adr: "ADR-002",
        rule: "ADR-002/shared-purity",
        file,
        line: imp.line,
        reason: `src/shared module imports forbidden layer "${imp.spec}" (resolved: "${norm}")`,
        remediation:
          "Keep src/shared/ pure (Zod schemas, constants, pure logic only). Move server/client-dependent code to its owning layer.",
      });
    }

    if (
      file.startsWith("src/server/") &&
      (norm === "src/client" || norm.startsWith("src/client/"))
    ) {
      violations.push({
        adr: "ADR-002",
        rule: "ADR-002/server-no-client",
        file,
        line: imp.line,
        reason: `Server module imports client module "${imp.spec}"`,
        remediation:
          "Extract shared pure helpers to src/shared/ and import from @/shared/.",
      });
    }

    if (
      file.startsWith("src/client/") &&
      !imp.isTypeOnly &&
      (norm.startsWith("src/server/") ||
        norm === "src/server" ||
        norm === "src/db" ||
        norm.startsWith("src/db/") ||
        norm === "cloudflare:workers")
    ) {
      violations.push({
        adr: "ADR-002",
        rule: "ADR-002/client-no-server-runtime",
        file,
        line: imp.line,
        reason: `Client module performs runtime import of server/db module "${imp.spec}"`,
        remediation:
          "Move shared schemas/constants to src/shared/ or use `import type` for pure types.",
      });
    }

    if (
      file.startsWith("src/") &&
      (norm.startsWith("web/") || norm.includes("/web/src"))
    ) {
      violations.push({
        adr: "ADR-002",
        rule: "ADR-002/src-no-web",
        file,
        line: imp.line,
        reason: `App source imports separate website workspace "${imp.spec}"`,
        remediation: "Move code shared between app and web/ into src/shared/.",
      });
    }

    if (
      file.startsWith("src/") &&
      (norm === "vendor/elmo" ||
        norm.startsWith("vendor/elmo/") ||
        norm.includes("/vendor/elmo"))
    ) {
      violations.push({
        adr: "ADR-002",
        rule: "ADR-002/no-elmo-runtime-import",
        file,
        line: imp.line,
        reason: `Relay source imports isolated vendor/elmo module "${imp.spec}"`,
        remediation:
          "Consume Elmo over its read-only HTTP API; never import vendor/elmo runtime modules.",
      });
    }

    if (
      file.startsWith("src/serverFunctions/") &&
      !LEGACY_DIRECT_DB_SERVER_FUNCTIONS.has(file) &&
      !imp.isTypeOnly &&
      (norm === "src/db" || norm.startsWith("src/db/"))
    ) {
      violations.push({
        adr: "ADR-002",
        rule: "ADR-002/server-functions-no-direct-db",
        file,
        line: imp.line,
        reason: `Server function imports "${imp.spec}" directly, bypassing service -> repository layering`,
        remediation:
          "Delegate database access to a service and repository under src/server/features/<feature>/.",
      });
    }
  }

  return violations;
}
