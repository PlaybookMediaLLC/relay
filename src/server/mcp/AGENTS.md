# `src/server/mcp/` Agent Guidance

- **Registration seam:** Register every MCP tool through `src/server/mcp/server.ts` and `instrumentMcpToolHandler` — never call raw `server.tool()` or `server.registerTool()` in tool files (`ADR-007/mcp-instrumented-handler`).
- **Per-tool tenant authorization:** Every project-scoped tool handler MUST wrap execution with `withMcpProjectAuth` (`src/server/mcp/project-auth.ts`) or an approved wrapper (`defineAiTool`, `createAnalyticsReportHandler`), verified per handler by `ADR-007/mcp-project-auth`.
- **Schemas & services:** Keep input schemas in `src/server/mcp/schemas.ts` and output schemas in `src/server/mcp/output-schemas.ts`. Delegate business logic to the same `src/server/features/<feature>/services/` service used by TanStack server functions.
- **Plugin version policy:** Adding a new MCP tool requires bumping all 3 `plugins/openseo/*/plugin.json` files together (patch by default, once per PR vs `origin/main`).
