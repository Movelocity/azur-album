ARG NODE_VERSION=20-alpine

# Stage 1: install dependencies
FROM node:${NODE_VERSION} AS deps

ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable && corepack prepare pnpm@9.12.3 --activate

WORKDIR /app

COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY packages/server/package.json ./packages/server/package.json
COPY packages/web/package.json ./packages/web/package.json
COPY packages/cli/package.json ./packages/cli/package.json

RUN pnpm install --frozen-lockfile

# Stage 2: build
FROM node:${NODE_VERSION} AS build

ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable && corepack prepare pnpm@9.12.3 --activate

WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/packages/server/node_modules ./packages/server/node_modules
COPY --from=deps /app/packages/web/node_modules ./packages/web/node_modules
COPY --from=deps /app/packages/cli/node_modules ./packages/cli/node_modules
COPY . .

RUN pnpm build
RUN pnpm --filter @azur-album/server exec tsc-alias

# Stage 3: production
FROM node:${NODE_VERSION} AS production

ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
ENV NODE_ENV=production

RUN corepack enable && corepack prepare pnpm@9.12.3 --activate && \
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

EXPOSE 3000

CMD ["dumb-init", "pnpm", "--filter", "@azur-album/server", "run", "start:api"]
