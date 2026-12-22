
FROM node:22-bookworm-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        openjdk-17-jre-headless \
        ca-certificates \
        curl \
        tini \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json package-lock.json ./

RUN npm ci --include=dev

# Download the Firebase emulators during image build
RUN npx --no-install firebase setup:emulators:firestore \
    && npx --no-install firebase setup:emulators:ui

COPY . .

# Allow connections from outside the container

RUN node -e "\
    const fs = require('fs'); \
    const config = JSON.parse(fs.readFileSync('firebase.json', 'utf8')); \
    for (const service of ['auth', 'firestore', 'ui']) { \
        config.emulators[service].host = '0.0.0.0'; \
    } \
    config.emulators.hub = { host: '127.0.0.1', port: 4400 }; \
    config.emulators.logging = { host: '127.0.0.1', port: 4500 }; \
    fs.writeFileSync('firebase.json', JSON.stringify(config, null, 2));"


RUN chmod +x /app/docker-entrypoint.sh

EXPOSE 5173 4000 8080 9099

HEALTHCHECK --interval=15s --timeout=5s --start-period=120s --retries=3 \
    CMD curl -fsS http://127.0.0.1:5173/ > /dev/null || exit 1

ENTRYPOINT ["/usr/bin/tini", "-g", "--"]

CMD ["/bin/bash", "/app/docker-entrypoint.sh"]
