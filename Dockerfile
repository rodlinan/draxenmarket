FROM node:22-alpine

WORKDIR /app
ENV NODE_ENV=production

RUN corepack enable
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile --prod

COPY server.js ./server.js
COPY public ./public

EXPOSE 3000
CMD ["node", "server.js"]
