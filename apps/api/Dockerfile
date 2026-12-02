FROM node:26.13.1-bookworm-slim AS build
WORKDIR /repo
# Node 25 and later no longer ship corepack, so pnpm is installed at the version package.json pins.
RUN npm install -g pnpm@12.23.0
COPY . .
RUN pnpm install --frozen-lockfile && pnpm turbo run build --filter=@madp/api... && pnpm deploy --filter=@madp/api --prod /out

FROM node:26.13.1-bookworm-slim
# Which commit this image was built from (shown in the console's sidebar and on /api/v1/health), so a deploy
# that still runs an old image is visible at a glance. Pass --build-arg MADP_BUILD=$(git rev-parse --short HEAD).
ARG MADP_BUILD=unknown
ENV MADP_BUILD=$MADP_BUILD
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /out .
COPY --from=build /repo/apps/api/drizzle ./drizzle
COPY --from=build /repo/apps/api/mailers ./mailers
USER node
EXPOSE 4000
CMD ["sh", "-c", "node dist/scripts/migrate.js && node dist/main.js"]
