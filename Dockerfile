FROM node:22-alpine

WORKDIR /app

# Install production dependencies first so this layer is cached between code changes
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY server.js ./
COPY src ./src
COPY public ./public

# Room data lives in a volume so it survives container rebuilds, and the app never runs as root
RUN mkdir /data && chown node:node /data
ENV NODE_ENV=production \
    ROOMS_FILE=/data/rooms-data.json
VOLUME /data
USER node

EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3001) + '/api/room/healthcheck').then(r => process.exit(r.status === 404 ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server.js"]
