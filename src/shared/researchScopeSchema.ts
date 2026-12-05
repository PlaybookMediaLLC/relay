import { z } from "zod";

/**
 * Zero-dependency (no `tldts`) schema and constants for research scopes so
 * routes and search validators do not pull the 110 KB public-suffix list into
 * the root client chunk.
 */
export const RESEARCH_SCOPES = [
  "exact_url",
  "subfolder",
  "domain",
  "subdomains",
] as const;

export type ResearchScope = (typeof RESEARCH_SCOPES)[number];

export const researchScopeSchema = z.enum(RESEARCH_SCOPES);

export const RESEARCH_SCOPE_LABELS: Record<ResearchScope, string> = {
  exact_url: "Exact URL",
  subfolder: "Subfolder",
  domain: "Domain",
  subdomains: "Subdomains",
};

/** Base wording for MCP `scope` params; tools append their own caveats. */
export const RESEARCH_SCOPE_PARAM_DESCRIPTION =
  "Research scope: 'domain' (hostname without subdomains), 'subdomains' (hostname plus all subdomains), 'subfolder' (path and its children), or 'exact_url' (one page). Defaults to 'subdomains' for root inputs and 'subfolder' when the input has a path.";

/** One-line explanations shown in the scope dropdown. */
export const RESEARCH_SCOPE_DESCRIPTIONS: Record<ResearchScope, string> = {
  exact_url: "One page only",
  subfolder: "The path and everything under it",
  domain: "The hostname, without subdomains",
  subdomains: "The domain plus all its subdomains",
};

/** Wildcard-style pattern examples shown under each scope option. */
export const RESEARCH_SCOPE_EXAMPLES: Record<ResearchScope, string> = {
  exact_url: "example.com/path",
  subfolder: "example.com/path/*",
  domain: "example.com/*",
  subdomains: "*.example.com/*",
};

/** Root inputs default to subdomains scope; inputs with a path to subfolder. */
export function defaultScopeForPath(path: string): ResearchScope {
  return path === "" ? "subdomains" : "subfolder";
}

/**
 * Lightweight scope derivation for route search defaults without importing
 * `tldts`. Mirrors `parseResearchTarget`'s path/root heuristic.
 */
export function inferDefaultScopeFromUrlInput(input: string): ResearchScope {
  const trimmed = input.trim();
  if (!trimmed) return "domain";
  const withProtocol = /^[a-zA-Z][a-zA-Z\d+.-]*:\/\//.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  try {
    const parsed = new URL(withProtocol);
    const hostname = parsed.hostname.toLowerCase().replace(/^www\./, "");
    if (
      !hostname ||
      !hostname.includes(".") ||
      !/^[a-z\d.-]+$/.test(hostname)
    ) {
      return "domain";
    }
    const path =
      parsed.pathname === "/" ? "" : parsed.pathname.replace(/\/+$/, "");
    return defaultScopeForPath(path);
  } catch {
    return "domain";
  }
}
