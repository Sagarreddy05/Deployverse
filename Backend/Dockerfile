FROM node:22-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY db.json ./db.json

ENV NODE_ENV=production

EXPOSE 3000

CMD ["npm", "run", "json-server"]
