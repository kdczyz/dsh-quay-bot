import Foundation
import Virtualization
import Darwin

/// Bidirectional TCP (127.0.0.1:hostPort) <-> Virtio-vsock (guestPort) bridge.
///
/// Why vsock instead of NAT DHCP IP lookup?
/// - Deterministic localhost binding with zero `/var/db/dhcpd_leases` race conditions.
/// - Works immediately as soon as guest init starts `vsock-bridge.py`.
/// - Preserves full-duplex HTTP/1.1 keep-alive, SSE, and binary WebSocket (`DSH1`) streams.
final class VsockProxy {
    private let listenHost: String
    private let listenPort: UInt16
    private let guestPort: UInt32
    private let vmQueue: DispatchQueue
    private weak var socketDevice: VZVirtioSocketDevice?

    private let ioQueue = DispatchQueue(label: "dsh.botvm.vsock.io", qos: .userInteractive, attributes: .concurrent)
    private let acceptQueue = DispatchQueue(label: "dsh.botvm.vsock.accept", qos: .userInteractive)
    private var listenFd: Int32 = -1
    private var acceptSource: DispatchSourceRead?
    private var stopped = false

    init(listenHost: String, listenPort: UInt16, guestPort: UInt32, vmQueue: DispatchQueue, socketDevice: VZVirtioSocketDevice) {
        self.listenHost = listenHost
        self.listenPort = listenPort
        self.guestPort = guestPort
        self.vmQueue = vmQueue
        self.socketDevice = socketDevice
    }

    deinit {
        stop()
    }

    func start() throws {
        let fd = Darwin.socket(AF_INET, SOCK_STREAM, 0)
        guard fd >= 0 else {
            throw NSError(domain: NSPOSIXErrorDomain, code: Int(errno), userInfo: [NSLocalizedDescriptionKey: "socket() failed"])
        }

        var yes: Int32 = 1
        setsockopt(fd, SOL_SOCKET, SO_REUSEADDR, &yes, socklen_t(MemoryLayout<Int32>.size))
        setsockopt(fd, SOL_SOCKET, SO_NOSIGPIPE, &yes, socklen_t(MemoryLayout<Int32>.size))

        // Non-blocking listen socket
        let flags = fcntl(fd, F_GETFL, 0)
        _ = fcntl(fd, F_SETFL, flags | O_NONBLOCK)

        var addr = sockaddr_in()
        addr.sin_len = UInt8(MemoryLayout<sockaddr_in>.size)
        addr.sin_family = sa_family_t(AF_INET)
        addr.sin_port = listenPort.bigEndian
        let bindIP = listenHost.isEmpty ? "127.0.0.1" : listenHost
        guard inet_pton(AF_INET, bindIP, &addr.sin_addr) == 1 else {
            Darwin.close(fd)
            throw NSError(domain: "VsockProxy", code: 2, userInfo: [NSLocalizedDescriptionKey: "Invalid listen host: \(bindIP)"])
        }

        let bindRes = withUnsafePointer(to: &addr) {
            $0.withMemoryRebound(to: sockaddr.self, capacity: 1) {
                Darwin.bind(fd, $0, socklen_t(MemoryLayout<sockaddr_in>.size))
            }
        }
        guard bindRes == 0 else {
            let err = errno
            Darwin.close(fd)
            throw NSError(domain: NSPOSIXErrorDomain, code: Int(err), userInfo: [NSLocalizedDescriptionKey: "bind(\(bindIP):\(listenPort)) failed (errno \(err))"])
        }

        guard Darwin.listen(fd, 128) == 0 else {
            let err = errno
            Darwin.close(fd)
            throw NSError(domain: NSPOSIXErrorDomain, code: Int(err), userInfo: [NSLocalizedDescriptionKey: "listen() failed"])
        }

        self.listenFd = fd

        let source = DispatchSource.makeReadSource(fileDescriptor: fd, queue: acceptQueue)
        source.setEventHandler { [weak self] in
            self?.acceptPending()
        }
        source.setCancelHandler {
            Darwin.close(fd)
        }
        self.acceptSource = source
        source.resume()
    }

    func stop() {
        guard !stopped else { return }
        stopped = true
        acceptSource?.cancel()
        acceptSource = nil
        listenFd = -1
    }

    private func acceptPending() {
        guard listenFd >= 0 else { return }
        while true {
            var clientAddr = sockaddr_in()
            var addrLen = socklen_t(MemoryLayout<sockaddr_in>.size)
            let clientFd = withUnsafeMutablePointer(to: &clientAddr) {
                $0.withMemoryRebound(to: sockaddr.self, capacity: 1) {
                    Darwin.accept(listenFd, $0, &addrLen)
                }
            }
            if clientFd < 0 {
                if errno == EAGAIN || errno == EWOULDBLOCK {
                    return
                }
                return
            }

            var yes: Int32 = 1
            setsockopt(clientFd, SOL_SOCKET, SO_NOSIGPIPE, &yes, socklen_t(MemoryLayout<Int32>.size))
            setsockopt(clientFd, IPPROTO_TCP, TCP_NODELAY, &yes, socklen_t(MemoryLayout<Int32>.size))

            bridgeClient(clientFd: clientFd)
        }
    }

    private func bridgeClient(clientFd: Int32) {
        vmQueue.async { [weak self] in
            guard let self = self, let device = self.socketDevice else {
                Darwin.close(clientFd)
                return
            }
            device.connect(toPort: self.guestPort) { result in
                switch result {
                case .failure:
                    Darwin.close(clientFd)
                case .success(let connection):
                    let session = BridgeSession(clientFd: clientFd, vsockConn: connection, ioQueue: self.ioQueue)
                    session.start()
                }
            }
        }
    }
}

/// Retains the `VZVirtioSocketConnection` for the full lifetime of a proxied connection
/// (ARC closing `VZVirtioSocketConnection` closes its underlying file descriptor).
private final class BridgeSession {
    private let clientFd: Int32
    private let vsockConn: VZVirtioSocketConnection
    private let vsockFd: Int32
    private let ioQueue: DispatchQueue
    private let closeLock = NSLock()
    private var closed = false

    init(clientFd: Int32, vsockConn: VZVirtioSocketConnection, ioQueue: DispatchQueue) {
        self.clientFd = clientFd
        self.vsockConn = vsockConn
        self.vsockFd = vsockConn.fileDescriptor
        self.ioQueue = ioQueue
        var yes: Int32 = 1
        setsockopt(vsockFd, SOL_SOCKET, SO_NOSIGPIPE, &yes, socklen_t(MemoryLayout<Int32>.size))
    }

    func start() {
        let group = DispatchGroup()

        group.enter()
        ioQueue.async { [self] in
            Self.pump(from: clientFd, to: vsockFd)
            _ = Darwin.shutdown(vsockFd, SHUT_WR)
            group.leave()
        }

        group.enter()
        ioQueue.async { [self] in
            Self.pump(from: vsockFd, to: clientFd)
            _ = Darwin.shutdown(clientFd, SHUT_WR)
            group.leave()
        }

        group.notify(queue: ioQueue) { [self] in
            self.cleanup()
        }
    }

    private static func pump(from srcFd: Int32, to dstFd: Int32) {
        let bufSize = 65536
        let buffer = UnsafeMutableRawPointer.allocate(byteCount: bufSize, alignment: 16)
        defer { buffer.deallocate() }

        while true {
            let nRead = Darwin.read(srcFd, buffer, bufSize)
            if nRead < 0 {
                if errno == EINTR { continue }
                return
            }
            if nRead == 0 {
                return
            }
            var offset = 0
            while offset < nRead {
                let nWritten = Darwin.write(dstFd, buffer.advanced(by: offset), nRead - offset)
                if nWritten < 0 {
                    if errno == EINTR { continue }
                    return
                }
                if nWritten == 0 {
                    return
                }
                offset += nWritten
            }
        }
    }

    private func cleanup() {
        closeLock.lock()
        defer { closeLock.unlock() }
        guard !closed else { return }
        closed = true
        Darwin.close(clientFd)
        // `vsockConn.close()` releases the underlying vsock file descriptor cleanly.
        vsockConn.close()
    }
}
