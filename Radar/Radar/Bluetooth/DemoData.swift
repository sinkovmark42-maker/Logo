#if DEBUG
import Foundation

/// Вымышленные устройства для симулятора, где Bluetooth нет.
/// Включается аргументом запуска «-demo» и не попадает в Release-сборку.
enum DemoData {
    static let isEnabled = ProcessInfo.processInfo.arguments.contains("-demo")
    static let opensSearch = ProcessInfo.processInfo.arguments.contains("-demoSearch")
    static let targetID = UUID(uuidString: "00000000-0000-0000-0000-00000000A14F")!

    static func start(on scanner: BluetoothScanner) {
        let others: [(String, String?, Int, Bool)] = [
            ("00000000-0000-0000-0000-0000000000B2", "Mi Band 8", -58, false),
            ("00000000-0000-0000-0000-0000000000C3", nil, -71, true),
            ("00000000-0000-0000-0000-0000000000D4", "JBL Flip 6", -80, false),
            ("00000000-0000-0000-0000-0000000000E5", nil, -92, false),
        ]
        scanner.ingest(id: UUID(), name: "Наушники", rssi: -84, isApple: false, isConnectable: true,
                       at: Date().addingTimeInterval(-200))
        let start = Date()
        Timer.scheduledTimer(withTimeInterval: 0.2, repeats: true) { _ in
            let elapsed = Date().timeIntervalSince(start)
            // Цель медленно приближается и удаляется.
            let level = -66 - 24 * cos(elapsed / 8)
            scanner.ingest(id: targetID, name: "iPhone 14", rssi: Int(level) + .random(in: -4...4),
                           isApple: true, isConnectable: true)
            for (id, name, rssi, apple) in others {
                scanner.ingest(id: UUID(uuidString: id)!, name: name, rssi: rssi + .random(in: -3...3),
                               isApple: apple, isConnectable: true)
            }
        }
    }
}
#endif
