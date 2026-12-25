FROM node:22.24.0-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

# Imagem dos gates: código-fonte, testes e devDependencies.
FROM deps AS gates
COPY tsconfig.json tsconfig.build.json vitest.config.ts ./
COPY migrations ./migrations
COPY src ./src
COPY test ./test
CMD ["sh", "-c", "npm run container:typecheck && npm run container:test"]

FROM deps AS build
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run container:build && npm prune --omit=dev --no-audit --no-fund

FROM node:22.24.0-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY migrations ./migrations
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]
