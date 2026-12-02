FROM node:26.13.1-bookworm-slim AS build
WORKDIR /repo
# Node 25 and later no longer ship corepack, so pnpm is installed at the version package.json pins.
RUN npm install -g pnpm@12.23.0
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm install --frozen-lockfile && pnpm turbo run build --filter=@madp/admin...

FROM node:26.13.1-bookworm-slim
# Which commit this image was built from (shown in the console's sidebar and on /api/v1/health), so a deploy
# that still runs an old image is visible at a glance. Pass --build-arg MADP_BUILD=$(git rev-parse --short HEAD).
ARG MADP_BUILD=unknown
ENV MADP_BUILD=$MADP_BUILD
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build /repo/apps/admin/.next/standalone ./
COPY --from=build /repo/apps/admin/.next/static ./apps/admin/.next/static
# Standalone output leaves out public/, so the brand logos and mailer images are copied in on their own.
COPY --from=build /repo/apps/admin/public ./apps/admin/public
USER node
EXPOSE 3000
CMD ["node", "apps/admin/server.js"]
