import Foundation

/// Куда движется сигнал: мы приближаемся, удаляемся или стоим на месте.
enum Trend: Equatable {
    case warmer, colder, steady
}

/// Сглаживает «прыгающий» RSSI и определяет «теплее / холоднее».
///
/// 1. Медиана трёх последних замеров убирает одиночные выбросы.
/// 2. Быстрое экспоненциальное среднее — это то, что видит пользователь.
/// 3. Разница быстрого и медленного среднего показывает направление изменения.
struct SignalFilter {
    private(set) var rssi: Double?
    private(set) var trend: Trend = .steady

    private var slow: Double = 0
    private var window: [Double] = []
    private var lastTime: Date?

    private let fastTau = 1.2
    private let slowTau = 5.0
    /// Порог включения выше порога выключения, чтобы подсказка не мигала.
    private let enterThreshold = 2.5
    private let exitThreshold = 1.0
    /// После такой паузы старые замеры уже ничего не значат.
    private let resetGap: TimeInterval = 10

    /// CoreBluetooth присылает 127, когда измерить сигнал не удалось.
    static func isValid(_ raw: Int) -> Bool {
        raw < 0 && raw >= -120
    }

    mutating func add(_ raw: Int, at time: Date) {
        guard Self.isValid(raw) else { return }

        if let lastTime, time.timeIntervalSince(lastTime) > resetGap {
            self = SignalFilter()
        }

        window.append(Double(raw))
        if window.count > 3 { window.removeFirst() }
        let sorted = window.sorted()
        // Для двух замеров берётся среднее, для одного или трёх — середина.
        let median = (sorted[(sorted.count - 1) / 2] + sorted[sorted.count / 2]) / 2

        guard let fast = rssi, let previous = lastTime else {
            rssi = median
            slow = median
            lastTime = time
            return
        }

        let dt = max(0, time.timeIntervalSince(previous))
        let newFast = fast + (median - fast) * (1 - exp(-dt / fastTau))
        slow += (median - slow) * (1 - exp(-dt / slowTau))
        rssi = newFast
        lastTime = time
        updateTrend(difference: newFast - slow)
    }

    private mutating func updateTrend(difference: Double) {
        if difference > enterThreshold {
            trend = .warmer
        } else if difference < -enterThreshold {
            trend = .colder
        } else if abs(difference) < exitThreshold {
            trend = .steady
        }
    }
}
