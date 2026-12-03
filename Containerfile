# Fully qualified so Podman and other runtimes don't prompt for (or guess) a registry
FROM docker.io/library/node:24-alpine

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

# No HEALTHCHECK here: it is not part of the OCI image format and is dropped by Podman/Buildah.
# The health check is defined in compose.yaml instead.
CMD ["node", "server.js"]
