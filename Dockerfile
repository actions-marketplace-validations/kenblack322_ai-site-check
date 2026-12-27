# MCP server (stdio) for Glama and other registries. Quick checks need no browser.
FROM node:22-slim
WORKDIR /app
ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY bin ./bin
COPY src ./src
ENTRYPOINT ["node", "bin/ai-site-check.mjs", "mcp"]
