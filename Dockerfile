# The Blood game server plus the web files, for any container host.

# ---- build ----
FROM ubuntu:24.04 AS build
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl git clang lld
ARG BLOOD_VERSION=0.0.28
RUN curl -fsSL "https://raw.githubusercontent.com/anomalyco/blood/v${BLOOD_VERSION}/tools/install/install.sh" -o /tmp/install.sh \
 && sh /tmp/install.sh --version "${BLOOD_VERSION}"
ENV PATH="/root/.blood/bin:${PATH}"
WORKDIR /src
COPY server/ ./
RUN rm -f royale && blood build --release && test -x royale

# ---- run ----
FROM ubuntu:24.04
RUN apt-get update && apt-get install -y --no-install-recommends tini && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build /src/royale ./royale
COPY public/ ./public/
RUN useradd --system royale
USER royale
ENV PORT=10000 PUBLIC_DIR=/app/public
EXPOSE 10000
# tini passes the host's stop signal on, so redeploys are quick
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["/app/royale"]
