FROM node:24-alpine

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY index.html tsconfig.json vite.config.ts ./
COPY shared ./shared
COPY connectors ./connectors
COPY coordinator ./coordinator
COPY runner ./runner
COPY web ./web
COPY public ./public

RUN npm run build

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=8080
ENV RUNNER_MODE=embedded
ENV TOVU_DB_PATH=/tmp/tovu.sqlite

EXPOSE 8080

CMD ["./node_modules/.bin/tsx", "coordinator/server.ts"]
