ARG NODE_VERSION=20-alpine

# Shared base: install pnpm once, reuse in all stages
FROM node:${NODE_VERSION} AS base

ARG HTTP_PROXY
ARG HTTPS_PROXY
ARG NO_PROXY
ARG NPM_REGISTRY

ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
ENV HTTP_PROXY=${HTTP_PROXY}
ENV HTTPS_PROXY=${HTTPS_PROXY}
ENV NO_PROXY=${NO_PROXY}

RUN corepack enable && corepack prepare pnpm@9.12.3 --activate

RUN if [ -n "$NPM_REGISTRY" ]; then \
      npm config set registry "$NPM_REGISTRY" && \
      pnpm config set registry "$NPM_REGISTRY"; \
    fi

# Stage 1: install dependencies
FROM base AS deps

ARG APK_MIRROR

WORKDIR /app

RUN if [ -n "$APK_MIRROR" ]; then \
      sed -i "s|https://dl-cdn.alpinelinux.org|$APK_MIRROR|g" /etc/apk/repositories; \
    fi && \
    apk add --no-cache python3 make g++

COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY packages/server/package.json ./packages/server/package.json
COPY packages/web/package.json ./packages/web/package.json
COPY packages/cli/package.json ./packages/cli/package.json

RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile

# Stage 2: build
FROM base AS build

WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/packages/server/node_modules ./packages/server/node_modules
COPY --from=deps /app/packages/web/node_modules ./packages/web/node_modules
COPY --from=deps /app/packages/cli/node_modules ./packages/cli/node_modules
COPY . .

RUN pnpm build
RUN pnpm --filter @azur-album/server exec tsc-alias

# Stage 3: production
FROM base AS production

ARG APK_MIRROR

ENV NODE_ENV=production

RUN if [ -n "$APK_MIRROR" ]; then \
      sed -i "s|https://dl-cdn.alpinelinux.org|$APK_MIRROR|g" /etc/apk/repositories; \
    fi && \
    apk add --no-cache dumb-init ffmpeg

WORKDIR /app

COPY package.json pnpm-workspace.yaml ./
COPY packages/server/package.json ./packages/server/package.json
COPY packages/web/package.json ./packages/web/package.json
COPY packages/cli/package.json ./packages/cli/package.json
COPY --from=build /app/packages/server/dist ./packages/server/dist
COPY --from=build /app/packages/web/dist ./packages/web/dist
COPY --from=build /app/packages/cli/dist ./packages/cli/dist
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/packages/server/node_modules ./packages/server/node_modules
COPY --from=deps /app/packages/web/node_modules ./packages/web/node_modules
COPY --from=deps /app/packages/cli/node_modules ./packages/cli/node_modules

EXPOSE 9130

CMD ["dumb-init", "pnpm", "--filter", "@azur-album/server", "run", "start:server"]
