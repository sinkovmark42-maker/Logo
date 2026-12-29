import Foundation

enum LastSeen {
    /// Устройство считается «в эфире», если его слышали не позже этого срока.
    static let freshInterval: TimeInterval = 10

    static func text(_ date: Date, now: Date = Date()) -> String {
        let seconds = Int(now.timeIntervalSince(date))
        switch seconds {
        case ..<3: return "сейчас"
        case ..<60: return "\(seconds) сек назад"
        case ..<3600: return "\(seconds / 60) мин назад"
        default:
            let formatter = DateFormatter()
            formatter.locale = Locale(identifier: "ru_RU")
            formatter.dateFormat = "d MMMM, HH:mm"
            return formatter.string(from: date)
        }
    }
}
