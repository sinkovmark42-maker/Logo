import Foundation

/// Переводит сглаженный RSSI в близость от 0 (далеко) до 1 (вплотную).
enum Proximity {
    static let far = -95.0
    static let near = -40.0

    static func value(rssi: Double) -> Double {
        min(1, max(0, (rssi - far) / (near - far)))
    }

    /// Пауза между сигналами: 1,4 с вдалеке и 0,1 с вплотную.
    static func beepInterval(_ proximity: Double) -> TimeInterval {
        let p = min(1, max(0, proximity))
        return 1.4 * pow(0.1 / 1.4, p)
    }

    static func title(_ proximity: Double) -> String {
        switch proximity {
        case 0.8...: return "Совсем рядом"
        case 0.55..<0.8: return "Близко"
        case 0.3..<0.55: return "Недалеко"
        default: return "Далеко"
        }
    }
}
