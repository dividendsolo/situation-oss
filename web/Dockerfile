FROM oven/bun:1.4.1-slim AS base
WORKDIR /app/web

FROM base AS deps
COPY web/package.json web/bun.lock ./
RUN --mount=type=cache,target=/root/.bun/install/cache bun install --frozen-lockfile

FROM base AS runtime-deps
COPY web/package.json web/bun.lock ./
RUN --mount=type=cache,target=/root/.bun/install/cache bun install --frozen-lockfile --production

FROM deps AS build
ARG BETTER_AUTH_URL=https://situation.dividendsolo.com
ENV NODE_ENV=production
ENV BETTER_AUTH_URL=$BETTER_AUTH_URL
COPY config /app/config
COPY web/ ./
RUN bun run build

FROM base AS runtime
ENV NODE_ENV=production
ENV PORT=3000
COPY --from=runtime-deps /app/web/node_modules ./node_modules
COPY --from=build /app/web/.next/standalone ./
COPY --from=build /app/web/.next/static ./.next/static
COPY --from=build /app/web/drizzle ./drizzle
COPY --from=build /app/web/src ./src
COPY --from=build /app/web/public ./public
COPY --from=build /app/web/bin ./bin
COPY --from=build /app/web/tsconfig.json ./tsconfig.json
COPY config /app/config
EXPOSE 3000
CMD ["bun", "src/cluster/serve.ts"]
