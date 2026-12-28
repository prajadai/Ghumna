FROM node:24-alpine AS development
WORKDIR /app
COPY package*.json ./
RUN npm ci
CMD ["npm", "run", "dev", "--", "--strictPort"]

FROM development AS build
COPY vite.config.mjs .
COPY frontend frontend
RUN npm run build
FROM nginx:stable-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
