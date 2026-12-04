FROM node:20-slim

WORKDIR /app

# Install dependencies (dev deps are needed for the Vite build).
COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build

# Optional headless Chromium for server-side video export.
# Build with --build-arg INSTALL_CHROME=0 to skip it and use browser export only.
ARG INSTALL_CHROME=1
RUN if [ "$INSTALL_CHROME" = "1" ]; then \
      apt-get update && \
      apt-get install -y --no-install-recommends chromium fonts-liberation ca-certificates && \
      rm -rf /var/lib/apt/lists/*; \
    fi
ENV CHROME_PATH=/usr/bin/chromium

# Drop build-only packages, then run the single Node entrypoint.
RUN npm prune --omit=dev
ENV NODE_ENV=production
ENV PORT=8080

EXPOSE 8080
CMD ["node", "server.js"]
