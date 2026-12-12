# `web/` Agent Guidance

- **Separate workspace:** `web/` has its own `package.json`, `pnpm-lock.yaml`, and dependency versions. Run checks with `pnpm --dir web run ...` (`check`, `build`, `format:check`).
- **One-way boundary:** `web/` may import pure modules from `../src/shared/` by relative path (verify dependency major compatibility in `web/package.json` first). `src/` MUST NEVER import anything from `web/` (`ADR-002/src-no-web`).
- **Public docs audience:** `web/content/docs/` is strictly user-facing product documentation—never place internal working notes, RFCs, or agent handoffs here.
- **Dev server port:** Respect `process.env.PORT` in `web/vite.config.ts` so `portless` and multi-agent worktrees do not collide.
