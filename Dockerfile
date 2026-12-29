FROM node:24.24.0-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY apps ./apps
COPY scripts ./scripts
COPY packages ./packages
COPY vite.config.ts tsconfig.json ./
RUN npm run build
FROM node:24.24.0-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev && mkdir /private && chown node:node /private
COPY --from=build /app/dist ./dist
COPY --from=build /app/.server ./.server
COPY migrations ./migrations
COPY server.js view-messages.js ./
USER node
ENV PRIVATE_DIR=/private BIND_HOST=0.0.0.0
EXPOSE 3000
CMD ["node","server.js"]
