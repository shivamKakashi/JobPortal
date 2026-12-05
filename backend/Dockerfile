# syntax=docker/dockerfile:1
# HiLabs Careers API. Debian slim rather than Alpine: the @node-rs/argon2 prebuilt binary needs glibc.

FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:22-bookworm-slim
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /app/package.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
USER node
# The host sets PORT (Render uses 10000); the app falls back to 4000.
EXPOSE 4000
CMD ["node", "dist/main.js"]
