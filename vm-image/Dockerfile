# Minimal Debian 12 (bookworm) Linux MicroVM rootfs for DSH BotScreen on macOS (Track 1B).
# Built for both linux/arm64 (Apple Silicon) and linux/amd64 (Intel Mac).
FROM debian:bookworm-slim

ENV DEBIAN_FRONTEND=noninteractive

# Install kernel (for extracting vmlinuz + initrd), Xvfb + lightweight desktop shell,
# Chromium browser, CJK/Emoji fonts, Python 3, and minimal network utilities.
RUN apt-get update -qq && apt-get install -y --no-install-recommends \
      linux-image-cloud-arm64 linux-image-cloud-amd64 2>/dev/null || true; \
    ARCH="$(dpkg --print-architecture)"; \
    if [ "$ARCH" = "arm64" ]; then \
      KPKG="linux-image-arm64"; \
    else \
      KPKG="linux-image-amd64"; \
    fi; \
    apt-get install -y --no-install-recommends \
      "$KPKG" initramfs-tools \
      iproute2 udhcpc ca-certificates procps kmod \
      python3 python3-venv \
      xvfb xauth xdotool xclip openbox \
      xterm pcmanfm dbus-x11 feh \
      chromium \
      fonts-noto-cjk fonts-noto-color-emoji \
      libwebp7 libjpeg62-turbo zlib1g && \
    ln -sf /usr/bin/chromium /usr/bin/google-chrome && \
    apt-get clean && rm -rf /var/lib/apt/lists/* /usr/share/doc/* /usr/share/man/*

# Ensure virtiofs & virtio-vsock modules are included in initramfs
RUN printf "virtio_blk\nvirtio_pci\nvirtio_net\nvirtio_balloon\nvirtio_console\nvirtiofs\nvmw_vsock_virtio_transport\next4\n" >> /etc/initramfs-tools/modules && \
    update-initramfs -u -k all

# Pre-install BotScreen Python runtime dependencies inside /opt/venv
RUN python3 -m venv /opt/venv && \
    /opt/venv/bin/pip install --no-cache-dir \
      fastapi uvicorn[standard] python-multipart pydantic pillow python-xlib websockets httpx numpy mss

COPY vsock-bridge.py /usr/local/bin/vsock-bridge.py
COPY guest-init.sh /sbin/dsh-init
RUN chmod +x /usr/local/bin/vsock-bridge.py /sbin/dsh-init && \
    ln -sf /sbin/dsh-init /sbin/init
