# Local development shortcuts. Run `make` to list them.
.DEFAULT_GOAL := help
SHELL := /bin/bash

# Switch to the Node version in .nvmrc when nvm is installed.
NODE := if [ -s "$$HOME/.nvm/nvm.sh" ]; then . "$$HOME/.nvm/nvm.sh" && nvm use >/dev/null; fi;

.PHONY: help install db db-stop migrate dev api web test seed-demo

help: ## List the targets
	@grep -E '^[a-z-]+:.*## ' $(MAKEFILE_LIST) | \
		awk -F':.*## ' '{printf "  make %-10s %s\n", $$1, $$2}'

install: ## Install API and web dependencies
	@$(NODE) (cd api && pnpm install) && (cd web && pnpm install)

db: ## Start the local database and wait until it is ready
	@cd api && docker compose up -d --wait

db-stop: ## Stop the local database (data is kept)
	@cd api && docker compose stop

migrate: db ## Apply pending database migrations
	@$(NODE) cd api && pnpm db:migrate

dev: migrate ## Database, API and web together; Ctrl+C stops everything
	@$(NODE) trap 'kill 0' INT TERM; \
	(cd api && pnpm start:dev) & \
	(cd web && pnpm dev) & \
	wait

api: migrate ## Database and API only (port from api/.env)
	@$(NODE) cd api && pnpm start:dev

web: ## Web only (http://localhost:5173), against an API already running
	@$(NODE) cd web && pnpm dev

test: migrate ## API e2e tests and web tests
	@$(NODE) (cd api && pnpm test:e2e) && (cd web && pnpm test)

seed-demo: migrate ## Create the demo organization (DEMO_* vars in api/.env)
	@$(NODE) cd api && pnpm seed:demo
