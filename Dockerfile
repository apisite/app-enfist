FROM alpine:3.23
ARG TARGETARCH
WORKDIR /opt/apisite
COPY .build/linux/${TARGETARCH}/ /usr/bin/
COPY scripts/db-init /usr/bin/db-init
COPY sql/rpc/*.sql sql/rpc/
COPY sql/enfist/*.sql sql/enfist/
COPY .build/sql/ sql/
COPY tmpl/ tmpl/
COPY static/ static/
USER 65532:65532
EXPOSE 8080
CMD ["/usr/bin/apisite", "--api.dsn=postgres://", "--rpc.prefix=/rpc"]
