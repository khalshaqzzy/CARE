# syntax=docker/dockerfile:1.7@sha256:a57df69d0ea827fb7266491f2813635de6f17269be881f696fbfdf2d83dda33e

ARG NODE_IMAGE=node:22.23.4-bookworm-slim@sha256:de170b39439eb0e5a3444ad7d60b015614a381e10fecae2e30ec9e735122f38d
ARG RUNTIME_IMAGE=gcr.io/distroless/cc-debian13:nonroot@sha256:54df941ed0d06a1bd95ef5e0ce391fd8d9f94b64782dc9a60062727849ee3f97

ARG PATCH_IMAGE=debian:trixie-slim@sha256:a99cfc517144bc59b1978475ec53b46ecabec7e43635402ee5b77cc54cd1b20a

# Signed Debian security packages overlay the frozen distroless runtime.
FROM ${PATCH_IMAGE} AS runtime-patch
ARG OPENSSL_VERSION=3.5.10-1~deb13u1
ARG ZSTD_VERSION=1.5.7+dfsg-1+deb13u1
ARG ZLIB_VERSION=1:1.3.dfsg+really1.3.1-1+deb13u1
ARG LIBC_VERSION=2.41-12+deb13u6
RUN apt-get update \
  && mkdir -p /patched/var/lib/dpkg/status.d \
  && apt-get install --yes --no-install-recommends --download-only --reinstall "libssl3t64=${OPENSSL_VERSION}" "openssl-provider-legacy=${OPENSSL_VERSION}" "libzstd1=${ZSTD_VERSION}" "zlib1g=${ZLIB_VERSION}" "libc6=${LIBC_VERSION}" \
  && for package in /var/cache/apt/archives/libssl3t64_*.deb /var/cache/apt/archives/openssl-provider-legacy_*.deb /var/cache/apt/archives/libzstd1_*.deb /var/cache/apt/archives/zlib1g_*.deb /var/cache/apt/archives/libc6_*.deb; do \
    dpkg-deb --extract "${package}" /patched; \
    dpkg-deb --control "${package}" /control; \
    name="$(dpkg-deb --field "${package}" Package)"; \
    cp /control/control "/patched/var/lib/dpkg/status.d/${name}"; \
    cp /control/md5sums "/patched/var/lib/dpkg/status.d/${name}.md5sums"; \
    rm -rf /control; \
  done \
  && rm -rf /var/lib/apt/lists/*

FROM ${NODE_IMAGE} AS build
WORKDIR /workspace

# Prisma resolves its Debian OpenSSL engine during generation.
# hadolint ignore=DL3008
RUN apt-get update \
  && apt-get install --yes --no-install-recommends openssl \
  && rm -rf /var/lib/apt/lists/*
RUN corepack enable && corepack prepare pnpm@11.8.0 --activate

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.json ./
COPY apps/api/package.json apps/api/package.json
COPY packages/contracts/package.json packages/contracts/package.json
RUN --mount=type=cache,id=care-pnpm,target=/root/.local/share/pnpm/store \
  pnpm install --frozen-lockfile --filter @care/api... --filter @care/contracts

COPY apps/api apps/api
COPY packages/contracts packages/contracts
RUN --mount=type=cache,id=care-pnpm,target=/root/.local/share/pnpm/store \
  pnpm --filter @care/api prisma:generate \
  && pnpm --filter @care/contracts build \
  && pnpm --filter @care/api build \
  && pnpm --filter @care/api deploy --prod --legacy /opt/api \
  && node /opt/api/node_modules/prisma/build/index.js generate --schema /opt/api/prisma/schema.prisma

FROM ${RUNTIME_IMAGE} AS runtime
ARG RELEASE_SHA=unknown
LABEL org.opencontainers.image.title="care-api" \
  org.opencontainers.image.revision="${RELEASE_SHA}" \
  org.opencontainers.image.source="https://github.com/khalshaqzzy/CARE"

ENV NODE_ENV=production \
  PORT=3000 \
  PATH=/nodejs/bin
WORKDIR /app

COPY --from=runtime-patch /patched/ /
COPY --from=build /usr/local/bin/node /nodejs/bin/node
COPY --from=build --chown=65532:65532 /opt/api/ ./

USER 65532:65532
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=5s --start-period=20s --retries=18 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/ready').then(async(r)=>{const b=await r.json();if(!r.ok||b.status!=='ready'||b.releaseSha!==process.env.RELEASE_SHA)process.exit(1)}).catch(()=>process.exit(1))"]
CMD ["node", "dist/main.js"]
