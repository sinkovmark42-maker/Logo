import Foundation

enum ModelState: Equatable {
    case unknown
    case waiting
    case known(String)
    case unavailable
}

/// Снимок состояния устройства для интерфейса.
struct Device: Identifiable, Equatable {
    let id: UUID
    var name: String?
    var model: ModelState = .unknown
    var isApple = false
    var isConnectable = false
    var signal = SignalFilter()
    let firstSeen: Date
    var lastSeen: Date

    static func == (a: Device, b: Device) -> Bool {
        a.id == b.id && a.lastSeen == b.lastSeen && a.name == b.name && a.model == b.model
    }

    var rssi: Double { signal.rssi ?? -120 }
    var proximity: Double { Proximity.value(rssi: rssi) }

    /// Хвост идентификатора помогает различать безымянные устройства.
    var shortID: String { String(id.uuidString.suffix(4)) }

    var modelTitle: String? {
        if case .known(let code) = model { return AppleModels.title(for: code) }
        return nil
    }

    var title: String {
        name ?? modelTitle ?? (isApple ? "Устройство Apple" : "Без имени")
    }

    var icon: String {
        let text = "\(modelTitle ?? "") \(name ?? "")".lowercased()
        if text.contains("iphone") { return "iphone" }
        if text.contains("ipad") { return "ipad" }
        if text.contains("watch") { return "applewatch" }
        if text.contains("airpods") { return "airpods" }
        if text.contains("mac") { return "laptopcomputer" }
        return isApple ? "apple.logo" : "dot.radiowaves.left.and.right"
    }

    func isFresh(now: Date = Date()) -> Bool {
        now.timeIntervalSince(lastSeen) < LastSeen.freshInterval
    }
}
