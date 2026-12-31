FROM node:24-slim AS deps
WORKDIR /app
RUN npm install -g pnpm@12.31.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/contracts/package.json packages/contracts/
COPY packages/database/package.json packages/database/
RUN pnpm install --frozen-lockfile
FROM deps AS build
COPY tsconfig.json ./
COPY packages/contracts ./packages/contracts
COPY apps ./apps
RUN pnpm build
FROM deps AS production
WORKDIR /runtime
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/contracts/package.json packages/contracts/
COPY packages/database/package.json packages/database/
RUN pnpm --filter filo --filter @filo/server --filter @filo/contracts install --offline --prod --frozen-lockfile
FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=production /runtime/node_modules ./node_modules
COPY --from=production /runtime/apps/server/node_modules ./apps/server/node_modules
COPY --from=production /runtime/packages/contracts/node_modules ./packages/contracts/node_modules
COPY package.json ./
COPY packages/contracts ./packages/contracts
COPY apps/server ./apps/server
COPY packages/database ./packages/database
COPY --from=build /app/apps/web/dist ./apps/web/dist
USER node
CMD ["node","apps/server/main.ts"]
