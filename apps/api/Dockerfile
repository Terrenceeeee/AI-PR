FROM node:22-bookworm-slim AS build
RUN apt-get -o Acquire::Retries=5 update \
    && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
RUN npm install -g pnpm@10.20.0
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
RUN pnpm install --frozen-lockfile --filter @pr-sentinel/api \
    && test -s apps/api/node_modules/prisma/package.json \
    && node -e "JSON.parse(require('fs').readFileSync('apps/api/node_modules/prisma/package.json','utf8'))"
COPY apps/api apps/api
RUN pnpm --filter @pr-sentinel/api prisma:generate \
    && pnpm --filter @pr-sentinel/api build

FROM build AS runtime
ENV NODE_ENV=production
WORKDIR /app/apps/api
EXPOSE 3000
# Generate a process-lifetime secret when no persistent JWT_SECRET is configured.
CMD ["sh", "-c", "export JWT_SECRET=${JWT_SECRET:-$(node -e \"process.stdout.write(require('crypto').randomBytes(32).toString('hex'))\")}; pnpm prisma:migrate:deploy && exec node dist/main.js"]
