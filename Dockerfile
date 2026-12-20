FROM ghcr.io/apisite/apisite:v0.7.1
ARG TARGETARCH
COPY .build/linux/${TARGETARCH}/pgmig /usr/bin/
COPY Makefile ./
COPY sql/rpc/*.sql sql/rpc/
COPY sql/enfist/*.sql sql/enfist/
COPY .build/sql/ sql/
COPY tmpl/ tmpl/
COPY static/ static/
USER 65532:65532
CMD ["/usr/bin/apisite", "--api.dsn=postgres://", "--rpc.prefix=/rpc"]
