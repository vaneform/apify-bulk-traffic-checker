# Multi-stage Dockerfile for Vaneform Bulk Website Traffic & Domain Analytics Actor
FROM apify/actor-node:22 AS builder

COPY package*.json ./
RUN npm ci --include=dev

COPY tsconfig.json ./
COPY src ./src
RUN npm run build

FROM apify/actor-node:22-slim

COPY --from=builder /usr/src/app/package*.json ./
RUN npm ci --omit=dev --ignore-scripts

COPY --from=builder /usr/src/app/dist ./dist
COPY .actor ./.actor

CMD ["npm", "start"]
