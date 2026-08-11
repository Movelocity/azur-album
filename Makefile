.PHONY: dev dev-server dev-web build typecheck db-push clean start service-up service-down up down mobile-install

# Ensure .env exists (shared by docker compose targets)
env-file:
	@if [ ! -f .env ]; then \
		echo "Creating .env from .env.example..."; \
		cp .env.example .env; \
	fi

# Start local development (server manages worker child + web)
dev:
	@echo "Starting Server (API + worker) and Web..."
	@make -j2 dev-server dev-web

# Individual services
dev-server:
	pnpm --filter @azur-album/server dev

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

# Production start (API + worker child process)
start:
	pnpm --filter @azur-album/server start

# Ensure data directory exists (SQLite + media live under DATA_DIR)
service-up: env-file
	@mkdir -p data
	@echo "DATA_DIR ready at ./data (SQLite: ./data/azur.db)"

# Start all Docker services including server (builds image when needed)
up: env-file
	@mkdir -p data
	@echo "Starting Docker server..."
	DOCKER_BUILDKIT=1 docker compose up -d --build

# Stop all Docker services
service-down down:
	@echo "Stopping Docker services..."
	docker compose down

# Android: release APK + adb install to first online device
# Optional: ADB_SERIAL=<serial> make mobile-install
mobile-install:
	bash packages/mobile/scripts/build-and-install.sh
