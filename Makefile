.DEFAULT_GOAL := help

NODE ?= node
ELMO_SCRIPT := scripts/elmo-submodule.mjs

# Forward any ELMO_* overrides directly via envp (no shell interpolation).
# Defaults live in scripts/elmo-submodule.mjs as the single source of truth.
export ELMO_SUBMODULE_PATH
export ELMO_FORK_URL
export ELMO_FORK_BRANCH
export ELMO_UPSTREAM_URL
export ELMO_UPSTREAM_BRANCH
export ELMO_UPSTREAM_REMOTE
export ELMO_SYNC_BRANCH

.PHONY: help elmo-init elmo-status elmo-diff elmo-pull elmo-pull-upstream elmo-verify

help: ## Show available Relay / Elmo submodule targets
	@printf "Relay Elmo submodule targets (M20):\n\n"
	@awk 'BEGIN {FS = ":.*## "} /^[a-zA-Z0-9_-]+:.*## / {printf "  make %-20s %s\n", $$1, $$2}' $(MAKEFILE_LIST)
	@printf "\nWorkflow (two-hop reviewed updates, see docs/maintainers/ELMO-EVIDENCE-INTEGRATION.md):\n"
	@printf "  1. make elmo-init           Initialize pinned vendor/elmo checkout and upstream remote\n"
	@printf "  2. make elmo-pull-upstream  Merge elmohq/elmo@main onto a review branch for a fork PR\n"
	@printf "  3. make elmo-pull           Advance vendor/elmo to latest PlaybookMediaLLC/elmo@main\n"
	@printf "  4. make elmo-verify         Verify gitlink, MIT license, and Relay import isolation\n"

elmo-init: ## Initialize pinned vendor/elmo submodule and configure elmohq/elmo upstream remote
	@$(NODE) $(ELMO_SCRIPT) init

elmo-status: ## Fetch fork/upstream refs and report pinned SHA vs. Playbook fork and upstream
	@$(NODE) $(ELMO_SCRIPT) status --fetch

elmo-diff: ## Show commits and risk-area diffs between pinned gitlink SHA and current vendor/elmo HEAD
	@$(NODE) $(ELMO_SCRIPT) diff

elmo-pull: ## Pull latest PlaybookMediaLLC/elmo@main commit into vendor/elmo for Relay PR review
	@$(NODE) $(ELMO_SCRIPT) pull

elmo-pull-upstream: ## Merge elmohq/elmo@main into a dated sync branch in vendor/elmo for a fork PR
	@$(NODE) $(ELMO_SCRIPT) pull-upstream

elmo-verify: ## Verify .gitmodules, 160000 gitlink, MIT license, and Relay import isolation
	@$(NODE) $(ELMO_SCRIPT) verify
