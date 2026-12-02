# Reviewer dashboard: build with Node, serve static files with nginx.
# Build context: repository root.
FROM node:22-alpine AS build
WORKDIR /repo
COPY package.json package-lock.json ./
COPY packages/ packages/
COPY apps/dashboard/ apps/dashboard/
# Workspaces not needed for the dashboard are skipped.
RUN npm ci --workspace @verifyfeed/dashboard --include-workspace-root --ignore-scripts
ARG VITE_API_BASE_URL=http://localhost:8000
ARG VITE_VERIFYFEED_MODE=connected
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL VITE_VERIFYFEED_MODE=$VITE_VERIFYFEED_MODE
RUN npx --workspace @verifyfeed/dashboard vite build

FROM nginx:1.27-alpine
COPY infrastructure/docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /repo/apps/dashboard/dist /usr/share/nginx/html
EXPOSE 80
