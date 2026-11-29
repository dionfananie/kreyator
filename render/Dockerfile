# Kreyator render service: Node 22 + Chromium + ffmpeg + group-c-render.
# Build context is this folder (render/).
FROM node:22-bookworm-slim

RUN apt-get update \
	&& apt-get install -y --no-install-recommends chromium ffmpeg fonts-noto-core ca-certificates \
	&& rm -rf /var/lib/apt/lists/*

# Chromium runs as root in the container, which needs --no-sandbox. The render
# module reads CHROME_PATH, so a wrapper adds the flag without patching it.
RUN printf '#!/bin/sh\nexec /usr/bin/chromium --no-sandbox --disable-dev-shm-usage "$@"\n' > /usr/local/bin/chromium-render \
	&& chmod +x /usr/local/bin/chromium-render
ENV CHROME_PATH=/usr/local/bin/chromium-render \
	NODE_ENV=production \
	PORT=8080

WORKDIR /app
COPY group-c-render/package.json group-c-render/package-lock.json ./group-c-render/
RUN cd group-c-render && npm ci --omit=dev
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY group-c-render ./group-c-render
COPY server.mjs ./

EXPOSE 8080
CMD ["node", "server.mjs"]
