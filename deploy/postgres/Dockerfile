# syntax=docker/dockerfile:1.7@sha256:a57df69d0ea827fb7266491f2813635de6f17269be881f696fbfdf2d83dda33e

ARG POSTGRES_IMAGE=postgres:16-alpine@sha256:cf78e76683b9ca8c5733cbbdce6c9262b45b6767934dd0a95e671f9a0fc20685
FROM ${POSTGRES_IMAGE} AS pgvector-build
ARG PGVECTOR_VERSION=0.8.6
ARG PGVECTOR_SHA256=10bf9938906e5d643bbc4a7eea104b6f57ba4898e5b76b20e60484ea1d5a7f8f
USER 0
SHELL ["/bin/ash", "-eo", "pipefail", "-c"]
# Build dependencies never enter the runtime stage.
# hadolint ignore=DL3018
RUN apk add --no-cache build-base ca-certificates \
  && wget --quiet --output-document=/tmp/pgvector.tar.gz "https://github.com/pgvector/pgvector/archive/refs/tags/v${PGVECTOR_VERSION}.tar.gz" \
  && echo "${PGVECTOR_SHA256}  /tmp/pgvector.tar.gz" | sha256sum -cs \
  && tar --extract --gzip --file=/tmp/pgvector.tar.gz --directory=/tmp \
  && make -C "/tmp/pgvector-${PGVECTOR_VERSION}" OPTFLAGS='' with_llvm=no \
  && make -C "/tmp/pgvector-${PGVECTOR_VERSION}" install with_llvm=no
USER 70:70

FROM ${POSTGRES_IMAGE}
LABEL org.opencontainers.image.title="care-postgres" \
  org.opencontainers.image.source="https://github.com/khalshaqzzy/CARE" \
  org.opencontainers.image.version="16-pgvector-0.8.6"
USER 0
# Stable Alpine now carries the patched libuuid release on both architectures.
RUN apk add --no-cache libcrypto3=3.5.10-r0 libssl3=3.5.10-r0 libuuid=2.42.3-r1 \
  musl=1.2.6-r3 musl-utils=1.2.6-r3 libxslt=1.1.43-r4 libxml2=2.13.9-r5 zlib=1.4-r0 krb5-libs=1.22.4-r0 \
  busybox=1.37.0-r34 busybox-binsh=1.37.0-r34 ssl_client=1.37.0-r34 \
  && rm -f /usr/local/bin/gosu
COPY --from=pgvector-build /usr/local/lib/postgresql/vector.so /usr/local/lib/postgresql/vector.so
COPY --from=pgvector-build /usr/local/share/postgresql/extension/vector* /usr/local/share/postgresql/extension/
COPY deploy/postgres/init/001-init.sql /docker-entrypoint-initdb.d/001-init.sql
USER 70:70
