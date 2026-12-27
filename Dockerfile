# One image for the whole CRM: builds the screens, then runs the backend that serves them.
FROM node:22-slim AS frontend
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

FROM node:22-slim
ENV NODE_ENV=production TZ=Asia/Kolkata
WORKDIR /app/backend
COPY backend/package*.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY backend/ ./
COPY --from=frontend /app/frontend/dist /app/frontend/dist
USER node
# npm start applies database migrations and the first admin before the server starts
CMD ["npm", "start"]
