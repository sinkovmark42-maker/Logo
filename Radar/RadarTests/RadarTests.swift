import AVFoundation
import XCTest
@testable import Radar

final class RadarTests: XCTestCase {
    private let start = Date(timeIntervalSince1970: 1_000_000)

    /// Подаёт замеры каждые 0,2 с.
    private func feed(_ filter: inout SignalFilter, _ values: [Int], from offset: Double = 0) {
        for (i, value) in values.enumerated() {
            filter.add(value, at: start.addingTimeInterval(offset + Double(i) * 0.2))
        }
    }

    func testIgnoresInvalidRSSI() {
        var filter = SignalFilter()
        filter.add(127, at: start)
        XCTAssertNil(filter.rssi)
    }

    func testSingleSpikeIsSuppressed() {
        var filter = SignalFilter()
        feed(&filter, Array(repeating: -70, count: 20) + [-30] + Array(repeating: -70, count: 5))
        XCTAssertEqual(filter.rssi!, -70, accuracy: 0.01)
    }

    func testSteadyNoiseGivesNoHint() {
        var filter = SignalFilter()
        let noise = [0, 4, -4, 2, -3, 3, -2, 1]
        for i in 0..<100 {
            filter.add(-70 + noise[i % noise.count], at: start.addingTimeInterval(Double(i) * 0.2))
            XCTAssertEqual(filter.trend, .steady)
        }
    }

    func testWarmerThenColderThenSteady() {
        var filter = SignalFilter()
        feed(&filter, (0..<30).map { -90 + $0 })
        XCTAssertEqual(filter.trend, .warmer)
        feed(&filter, (0..<50).map { -60 - $0 / 2 }, from: 6)
        XCTAssertEqual(filter.trend, .colder)
        feed(&filter, Array(repeating: -85, count: 100), from: 16)
        XCTAssertEqual(filter.trend, .steady)
    }

    func testFilterRestartsAfterLongGap() {
        var filter = SignalFilter()
        feed(&filter, Array(repeating: -90, count: 10))
        filter.add(-50, at: start.addingTimeInterval(60))
        XCTAssertEqual(filter.rssi, -50)
        XCTAssertEqual(filter.trend, .steady)
    }

    func testProximityAndBeepInterval() {
        XCTAssertEqual(Proximity.value(rssi: -120), 0)
        XCTAssertEqual(Proximity.value(rssi: -20), 1)
        XCTAssertEqual(Proximity.beepInterval(0), 1.4, accuracy: 0.001)
        XCTAssertEqual(Proximity.beepInterval(1), 0.1, accuracy: 0.001)
        XCTAssertLessThan(Proximity.beepInterval(0.6), Proximity.beepInterval(0.5))
    }

    func testLastSeenText() {
        XCTAssertEqual(LastSeen.text(start, now: start.addingTimeInterval(1)), "сейчас")
        XCTAssertEqual(LastSeen.text(start, now: start.addingTimeInterval(42)), "42 сек назад")
        XCTAssertEqual(LastSeen.text(start, now: start.addingTimeInterval(200)), "3 мин назад")
    }

    func testModelNames() {
        XCTAssertEqual(AppleModels.title(for: "iPhone14,7"), "iPhone 14")
        XCTAssertEqual(AppleModels.title(for: "Watch7,1"), "Watch7,1")
    }

    func testReplacementAfterAddressChange() {
        let scanner = BluetoothScanner()
        let old = UUID(), neighbour = UUID(), new = UUID(), headphones = UUID()
        func hear(_ id: UUID, _ rssi: Int, apple: Bool = true, at t: Double) {
            scanner.ingest(id: id, name: nil, rssi: rssi, isApple: apple, isConnectable: true,
                           at: start.addingTimeInterval(t))
        }
        hear(old, -60, at: 0)
        hear(neighbour, -61, at: 0)
        hear(old, -60, at: 100)
        hear(new, -62, at: 102)
        hear(headphones, -60, apple: false, at: 102)
        hear(neighbour, -61, at: 115)
        hear(new, -62, at: 115)

        scanner.track(old)
        let found = scanner.replacements(for: scanner.target!, now: start.addingTimeInterval(116))
        XCTAssertEqual(found.map(\.id), [new])
    }

    func testLooksLikeApple() {
        func check(_ name: String?, _ data: [UInt8]?, connectable: Bool, tx: Bool) -> Bool {
            BluetoothScanner.looksLikeApple(name: name, manufacturer: data.map { Data($0) },
                                            isConnectable: connectable, hasTxPower: tx)
        }
        XCTAssertTrue(check(nil, [0x4C, 0x00, 0x10], connectable: false, tx: false))
        XCTAssertTrue(check(nil, nil, connectable: true, tx: true))
        XCTAssertFalse(check(nil, nil, connectable: false, tx: false))
        XCTAssertFalse(check(nil, [0x59, 0x00], connectable: true, tx: true))
        XCTAssertFalse(check("MELK-OA10W", nil, connectable: true, tx: false))
    }

    func testToneIsPlayable() throws {
        let player = try AVAudioPlayer(data: Tone.wav(frequency: 1100, duration: 0.07))
        XCTAssertEqual(player.duration, 0.07, accuracy: 0.005)
    }
}
