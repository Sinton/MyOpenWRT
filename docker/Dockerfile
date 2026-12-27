# Build only this subdirectory. Device backups never enter the image.
ARG BASE_IMAGE=debian:bookworm-slim@sha256:89752e4ca018819124905ecbc6990f385c0e2aab3b7cf7ccb104d7ad3fc5ab5b
FROM ${BASE_IMAGE}

ARG DEBIAN_MIRROR=deb.debian.org
RUN set -eu; \
    sed -i "s/deb.debian.org/$DEBIAN_MIRROR/g" /etc/apt/sources.list.d/debian.sources; \
    export DEBIAN_FRONTEND=noninteractive; \
    apt-get -o Acquire::Retries=2 -o Acquire::http::Timeout=25 -o APT::Update::Error-Mode=any update; \
    apt-get -o Acquire::Retries=2 -o Acquire::http::Timeout=25 install -y --no-install-recommends \
      build-essential binutils bison bzip2 ca-certificates curl file flex gawk gettext git \
      libelf-dev libncurses-dev libssl-dev patch perl pkg-config python3 python3-setuptools \
      python3-venv rsync squashfs-tools unzip wget xz-utils zlib1g-dev zstd; \
    apt-get clean; rm -rf /var/lib/apt/lists/*

RUN set -eu; export DEBIAN_FRONTEND=noninteractive; \
    apt-get -o Acquire::Retries=2 -o APT::Update::Error-Mode=any update; \
    apt-get install -y --no-install-recommends device-tree-compiler u-boot-tools; \
    apt-get clean; rm -rf /var/lib/apt/lists/*
ENV LANG=C.UTF-8 LC_ALL=C.UTF-8 HOME=/work/home
WORKDIR /work
USER 1000:1000
CMD ["bash", "/builder/imagebuilder.sh"]
