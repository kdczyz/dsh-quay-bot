import AppKit
import Foundation

struct OverlayState {
  var tracking = false
  var windowId: CGWindowID = 0
  var pid: pid_t = 0
  var label = "Computer Use"
  var pointer: CGPoint?
  var clicking = false
}

func jsonNumber(_ value: Any?) -> Double? {
  if let n = value as? NSNumber { return n.doubleValue }
  if let n = value as? Double { return n }
  if let n = value as? Int { return Double(n) }
  if let s = value as? String, let n = Double(s) { return n }
  return nil
}

final class NeonView: NSView {
  var label = "Computer Use"
  var pointer: CGPoint?
  var clicking = false
  var phase: CGFloat = 0
  let pad: CGFloat = 10

  override var isOpaque: Bool { false }

  override func draw(_ dirtyRect: NSRect) {
    guard let ctx = NSGraphicsContext.current?.cgContext else { return }
    ctx.clear(bounds)

    let inset: CGFloat = pad + 1
    let rect = bounds.insetBy(dx: inset, dy: inset)
    let glow = 0.55 + 0.45 * sin(phase)
    let neon = NSColor(calibratedRed: 0.212, green: 0.659, blue: 1.0, alpha: 0.95)
    let core = NSColor(calibratedRed: 0.78, green: 0.95, blue: 1.0, alpha: 1)

    ctx.setShadow(offset: .zero, blur: 18 + 10 * glow, color: neon.withAlphaComponent(0.95).cgColor)
    ctx.setStrokeColor(neon.cgColor)
    ctx.setLineWidth(4)
    let path = CGPath(roundedRect: rect, cornerWidth: 10, cornerHeight: 10, transform: nil)
    ctx.addPath(path)
    ctx.strokePath()

    ctx.setShadow(offset: .zero, blur: 0, color: nil)
    ctx.setStrokeColor(core.cgColor)
    ctx.setLineWidth(1.5)
    ctx.addPath(path)
    ctx.strokePath()

    let banner = "正在控制 · \(label)" as NSString
    let attrs: [NSAttributedString.Key: Any] = [
      .font: NSFont.systemFont(ofSize: 12, weight: .semibold),
      .foregroundColor: NSColor.white,
    ]
    let size = banner.size(withAttributes: attrs)
    let bannerRect = NSRect(
      x: (bounds.width - size.width) / 2 - 12,
      y: bounds.height - size.height - 22,
      width: size.width + 24,
      height: size.height + 10
    )
    ctx.setFillColor(NSColor(calibratedRed: 0.03, green: 0.10, blue: 0.18, alpha: 0.88).cgColor)
    ctx.setStrokeColor(neon.withAlphaComponent(0.8).cgColor)
    ctx.setLineWidth(1)
    let bannerPath = CGPath(roundedRect: bannerRect, cornerWidth: 8, cornerHeight: 8, transform: nil)
    ctx.addPath(bannerPath)
    ctx.drawPath(using: .fillStroke)
    banner.draw(at: NSPoint(x: bannerRect.minX + 12, y: bannerRect.minY + 5), withAttributes: attrs)

    if let pointer {
      let pulse = clicking ? 1.18 : (1.0 + 0.12 * sin(phase * 2))
      let radius: CGFloat = 13 * pulse
      let ring = CGRect(x: pointer.x - radius, y: pointer.y - radius, width: radius * 2, height: radius * 2)
      ctx.setShadow(offset: .zero, blur: 14, color: neon.cgColor)
      ctx.setStrokeColor((clicking ? NSColor.white : neon).cgColor)
      ctx.setLineWidth(2)
      ctx.strokeEllipse(in: ring)
      ctx.setFillColor(NSColor.white.cgColor)
      ctx.fillEllipse(in: CGRect(x: pointer.x - 2, y: pointer.y - 2, width: 4, height: 4))
    }
  }
}

final class OverlayController {
  let panel: NSPanel
  let view: NeonView
  var state = OverlayState()
  var timer: Timer?
  var windowSize = CGSize(width: 100, height: 100)

  init() {
    view = NeonView(frame: NSRect(x: 0, y: 0, width: 120, height: 120))
    panel = NSPanel(
      contentRect: view.frame,
      styleMask: [.borderless, .nonactivatingPanel],
      backing: .buffered,
      defer: false
    )
    panel.isOpaque = false
    panel.backgroundColor = .clear
    panel.hasShadow = false
    panel.ignoresMouseEvents = true
    panel.level = .statusBar
    panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary]
    panel.hidesOnDeactivate = false
    panel.contentView = view
    panel.orderOut(nil)
  }

  func start() {
    timer = Timer.scheduledTimer(withTimeInterval: 1.0 / 30.0, repeats: true) { [weak self] _ in
      self?.tick()
    }
    if let timer { RunLoop.main.add(timer, forMode: .common) }
  }

  func apply(_ json: [String: Any]) {
    let op = json["op"] as? String ?? ""
    if op == "hide" {
      state.tracking = false
      state.pointer = nil
      view.pointer = nil
      panel.orderOut(nil)
      return
    }
    if op == "track" {
      state.tracking = true
      state.windowId = CGWindowID(jsonNumber(json["window_id"]) ?? 0)
      state.pid = pid_t(jsonNumber(json["pid"]) ?? 0)
      state.label = (json["label"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? "Computer Use"
      view.label = state.label
      tick()
      return
    }
    if op == "pointer" {
      if let x = jsonNumber(json["x"]), let y = jsonNumber(json["y"]) {
        state.pointer = CGPoint(x: x, y: y)
        state.clicking = (json["click"] as? Bool) ?? ((json["click"] as? NSNumber)?.boolValue ?? false)
        view.clicking = state.clicking
        view.needsDisplay = true
      }
    }
  }

  private func tick() {
    view.phase += 0.12
    guard state.tracking, let bounds = windowBounds() else {
      if state.tracking { panel.orderOut(nil) }
      view.needsDisplay = true
      return
    }
    windowSize = bounds.size
    let cocoa = cocoaRect(fromTopLeft: bounds)
    let pad = view.pad
    panel.setFrame(cocoa.insetBy(dx: -pad, dy: -pad), display: true)
    if let pointer = state.pointer {
      let clampedX = min(max(pointer.x, 8), max(8, windowSize.width - 8))
      let clampedY = min(max(pointer.y, 8), max(8, windowSize.height - 8))
      view.pointer = CGPoint(
        x: pad + clampedX,
        y: pad + (windowSize.height - clampedY)
      )
    } else {
      view.pointer = nil
    }
    view.label = state.label
    view.clicking = state.clicking
    view.needsDisplay = true
    panel.orderFrontRegardless()
  }

  private func windowBounds() -> CGRect? {
    let options = CGWindowListOption(arrayLiteral: .optionIncludingWindow)
    guard let info = CGWindowListCopyWindowInfo(options, state.windowId) as? [[String: Any]],
          let first = info.first,
          let dict = first[kCGWindowBounds as String] as? [String: Any] else { return nil }
    let x = CGFloat((dict["X"] as? NSNumber)?.doubleValue ?? 0)
    let y = CGFloat((dict["Y"] as? NSNumber)?.doubleValue ?? 0)
    let w = CGFloat((dict["Width"] as? NSNumber)?.doubleValue ?? 0)
    let h = CGFloat((dict["Height"] as? NSNumber)?.doubleValue ?? 0)
    if w < 8 || h < 8 { return nil }
    return CGRect(x: x, y: y, width: w, height: h)
  }

  private func cocoaRect(fromTopLeft rect: CGRect) -> CGRect {
    let screens = NSScreen.screens
    let primary = screens.first { $0.frame.origin == .zero } ?? NSScreen.main ?? screens[0]
    let maxY = primary.frame.maxY
    return CGRect(x: rect.origin.x, y: maxY - rect.origin.y - rect.height, width: rect.width, height: rect.height)
  }
}

let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let controller = OverlayController()
controller.start()

DispatchQueue.global(qos: .userInteractive).async {
  while let line = readLine(strippingNewline: true) {
    guard let data = line.data(using: .utf8),
          let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { continue }
    DispatchQueue.main.async { controller.apply(json) }
  }
  DispatchQueue.main.async { NSApp.terminate(nil) }
}

app.run()
