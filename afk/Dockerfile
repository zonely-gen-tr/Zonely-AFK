FROM node:22-bookworm-slim

WORKDIR /app

ENV NODE_ENV=production
ENV npm_config_update_notifier=false
ENV npm_config_fund=false
ENV npm_config_audit=false
ENV npm_config_progress=false
ENV npm_config_registry=https://registry.npmjs.org/

COPY package*.json ./

RUN npm ci --ignore-scripts --omit=dev --no-audit --no-fund --no-progress

COPY src ./src
RUN mkdir -p /data && chown node:node /data
USER node

EXPOSE 8787

CMD ["node", "src/server.js"]
