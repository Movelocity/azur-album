.PHONY: dev dev-server dev-web dev-worker build typecheck db-push clean start start-worker

# Start everything for local development (API + Worker + Web)
dev:
	@echo "Starting API, Worker, and Web..."
	@make -j3 dev-server dev-worker dev-web

# Individual services
dev-server:
	pnpm --filter @azur-album/server dev

dev-worker:
	pnpm --filter @azur-album/server dev:worker

dev-web:
	pnpm --filter @azur-album/web dev

# Build all packages
build:
	pnpm build

# Type check
typecheck:
	pnpm typecheck

# Push database schema
db-push:
	pnpm --filter @azur-album/server db:push

# Clean build artifacts
clean:
	rm -rf packages/*/dist packages/*/node_modules node_modules

# Production start (API only, worker needs separate process)
start:
	pnpm --filter @azur-album/server start

# Production worker start
start-worker:
	pnpm --filter @azur-album/server start:worker
