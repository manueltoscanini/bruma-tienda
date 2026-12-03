FROM node:22-alpine
LABEL org.opencontainers.image.source="https://github.com/manueltoscanini/bruma-tienda"
WORKDIR /app
COPY package.json server.mjs store.mjs ./
COPY public ./public
ENV HOST=0.0.0.0
ENV PORT=3000
ENV SECURE_COOKIE=1
EXPOSE 3000
CMD ["node", "server.mjs"]
