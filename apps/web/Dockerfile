# syntax=docker/dockerfile:1

FROM node:20-alpine AS base
WORKDIR /app
RUN apk add --no-cache libc6-compat
RUN corepack enable

FROM base AS deps
COPY . .
RUN pnpm install --frozen-lockfile=false

FROM deps AS build
RUN pnpm --filter @uzeed/web build

FROM node:20-alpine AS prod
WORKDIR /app
ENV NODE_ENV=production

# Next standalone output
COPY --from=build /app/apps/web/.next/standalone ./
COPY --from=build /app/apps/web/.next/static ./.next/static
COPY --from=build /app/apps/web/public ./apps/web/public

EXPOSE 3000
CMD ["node", "apps/web/server.js"]
