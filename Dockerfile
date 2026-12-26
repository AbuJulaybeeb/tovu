FROM node:24-alpine

WORKDIR /app

COPY backend/package.json ./package.json
COPY backend/src ./src

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=8080

EXPOSE 8080

CMD ["node", "src/server.js"]

