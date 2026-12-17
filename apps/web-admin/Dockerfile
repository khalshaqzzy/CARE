# syntax=docker/dockerfile:1.7@sha256:a57df69d0ea827fb7266491f2813635de6f17269be881f696fbfdf2d83dda33e

ARG NODE_IMAGE=node:22.23.4-bookworm-slim@sha256:de170b39439eb0e5a3444ad7d60b015614a381e10fecae2e30ec9e735122f38d
ARG STATIC_IMAGE=nginxinc/nginx-unprivileged:1.31.4-alpine@sha256:901e944d1f4fc2bd077e8f5568b98c1f6f8cdacf6b97a87747c43134a339b9a7

FROM ${NODE_IMAGE} AS build
ARG RELEASE_SHA=unknown
WORKDIR /workspace
RUN corepack enable && corepack prepare pnpm@11.8.0 --activate

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.json ./
COPY apps/web-admin/package.json apps/web-admin/package.json
COPY packages/contracts/package.json packages/contracts/package.json
COPY packages/frontend-core/package.json packages/frontend-core/package.json
COPY packages/ui/package.json packages/ui/package.json
RUN --mount=type=cache,id=care-pnpm,target=/root/.local/share/pnpm/store \
  pnpm install --frozen-lockfile --filter @care/web-admin...

COPY apps/web-admin apps/web-admin
COPY packages/contracts packages/contracts
COPY packages/frontend-core packages/frontend-core
COPY packages/ui packages/ui
RUN pnpm --filter @care/web-admin... build \
  && test ! -e apps/web-admin/dist/manifest.webmanifest \
  && test ! -e apps/web-admin/dist/sw.js \
  && node --input-type=module -e "import{writeFileSync}from'node:fs';writeFileSync('apps/web-admin/dist/release.json',JSON.stringify({application:'care-web-admin',releaseSha:process.argv[1]})+'\\n')" "${RELEASE_SHA}"

FROM ${STATIC_IMAGE} AS runtime
ARG RELEASE_SHA=unknown
LABEL org.opencontainers.image.title="care-web-admin" \
  org.opencontainers.image.revision="${RELEASE_SHA}" \
  org.opencontainers.image.source="https://github.com/khalshaqzzy/CARE"
USER 0
# Pinned alpine packages: force patched versions past the frozen base image
# so the Trivy gate stays green between base-image digest bumps.
# Use a stable Alpine main mirror alongside the base repository to avoid stale
# CDN indexes during patched-package rollovers; exact revisions still fail closed.
RUN apk add --no-cache --repository https://dl-4.alpinelinux.org/v3.24/main \
  libcrypto3=3.5.10-r0 libssl3=3.5.10-r0 libexpat=2.11.0-r0 libuuid=2.42.3-r1 pcre2=10.49-r0 \
  tiff=4.7.2-r0 libx11=1.8.14-r0 brotli-libs=1.2.1-r0 curl=8.23.0-r0 libcurl=8.23.0-r0 \
  musl=1.2.6-r3 musl-utils=1.2.6-r3 libxslt=1.1.43-r4 libxml2=2.13.9-r5 zlib=1.4-r0 \
  busybox=1.37.0-r34 busybox-binsh=1.37.0-r34 ssl_client=1.37.0-r34
COPY deploy/nginx/spa.conf /etc/nginx/conf.d/default.conf
COPY --from=build --chown=101:101 /workspace/apps/web-admin/dist/ /usr/share/nginx/html/
USER 101
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=5s --start-period=10s --retries=12 \
  CMD ["wget", "--quiet", "--tries=1", "--spider", "http://127.0.0.1:8080/healthz"]
