# syntax=docker/dockerfile:1.7@sha256:a57df69d0ea827fb7266491f2813635de6f17269be881f696fbfdf2d83dda33e

ARG GO_IMAGE=golang:1.26.12-alpine@sha256:4d2cf55d41880773be5cf6ad35fbdd53d3555d44e476a7892594482eac973bbe
ARG RUNTIME_IMAGE=gcr.io/distroless/static-debian12:nonroot@sha256:afa5c872c891853ca7fcf1f12c3edb23f7eeef36189728842dd51042ff57f7ab

FROM ${GO_IMAGE} AS build
WORKDIR /build
RUN --mount=type=cache,id=care-caddy-go-mod,target=/go/pkg/mod \
  --mount=type=cache,id=care-caddy-go-build,target=/root/.cache/go-build \
  printf '%s\n' \
    'package main' \
    'import (' \
    '  caddycmd "github.com/caddyserver/caddy/v2/cmd"' \
    '  _ "github.com/caddyserver/caddy/v2/modules/standard"' \
    ')' \
    'func main() { caddycmd.Main() }' > main.go \
  && go mod init care/caddy \
  && go get github.com/caddyserver/caddy/v2@v2.11.4 \
  && go get golang.org/x/crypto@v0.60.0 golang.org/x/net@v0.64.0 golang.org/x/text@v0.44.0 google.golang.org/grpc@v1.83.2 \
    github.com/klauspost/compress@v1.20.2 github.com/go-jose/go-jose/v4@v4.1.6 github.com/go-chi/chi/v5@v5.3.2 \
  && go mod tidy \
  && CGO_ENABLED=0 go build -trimpath -ldflags='-s -w' -o /out/caddy .

FROM ${RUNTIME_IMAGE} AS runtime
ARG RELEASE_SHA=unknown
LABEL org.opencontainers.image.title="care-caddy" \
  org.opencontainers.image.revision="${RELEASE_SHA}" \
  org.opencontainers.image.source="https://github.com/khalshaqzzy/CARE"
ENV XDG_CONFIG_HOME=/config XDG_DATA_HOME=/data
COPY --from=build /out/caddy /usr/bin/caddy
USER 65532:65532
EXPOSE 80 443 443/udp
ENTRYPOINT ["/usr/bin/caddy"]
CMD ["run", "--config", "/etc/caddy/Caddyfile", "--adapter", "caddyfile"]
