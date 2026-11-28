# Step 1: build the React frontend
FROM node:22-alpine AS build-frontend
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

# Step 2: backend + built frontend
FROM node:22-alpine
RUN apk add --no-cache docker-cli docker-cli-compose docker-cli-buildx git su-exec smartmontools

WORKDIR /app
COPY server/package*.json ./server/
RUN cd server && npm ci --omit=dev && npm cache clean --force
COPY server ./server
COPY --from=build-frontend /app/dist ./dist
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod +x /usr/local/bin/docker-entrypoint.sh && mkdir -p /app/server/data

ENV NODE_ENV=production
# The entrypoint fixes data-folder ownership, then runs the app as PUID:PGID.
ENTRYPOINT ["docker-entrypoint.sh"]
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT:-3000}/api/setup-status" >/dev/null || exit 1
CMD ["node", "server/index.js"]
