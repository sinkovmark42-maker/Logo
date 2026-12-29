import AVFoundation
import UIKit

/// Звук и вибрация, которые учащаются при приближении.
@MainActor
final class Beacon: ObservableObject {
    /// nil — молчать.
    var proximity: Double?
    var sound = true
    var vibration = true

    private var timer: Timer?
    private var lastBeep = Date.distantPast
    private var player: AVAudioPlayer?
    private let haptics = UIImpactFeedbackGenerator(style: .heavy)

    func start() {
        guard timer == nil else { return }
        // .playback — чтобы сигнал был слышен и в беззвучном режиме.
        try? AVAudioSession.sharedInstance().setCategory(.playback, options: .mixWithOthers)
        try? AVAudioSession.sharedInstance().setActive(true)
        player = try? AVAudioPlayer(data: Tone.wav(frequency: 1100, duration: 0.07))
        player?.prepareToPlay()
        haptics.prepare()

        // Короткий шаг: темп меняется сразу, не дожидаясь конца длинной паузы.
        let timer = Timer(timeInterval: 0.025, repeats: true) { [weak self] _ in
            MainActor.assumeIsolated { self?.tick() }
        }
        RunLoop.main.add(timer, forMode: .common)
        self.timer = timer
    }

    func stop() {
        timer?.invalidate()
        timer = nil
        proximity = nil
        player = nil
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }

    private func tick() {
        guard let proximity else { return }
        let now = Date()
        guard now.timeIntervalSince(lastBeep) >= Proximity.beepInterval(proximity) else { return }
        lastBeep = now
        if sound {
            player?.currentTime = 0
            player?.play()
        }
        if vibration {
            haptics.impactOccurred(intensity: 0.5 + 0.5 * proximity)
            haptics.prepare()
        }
    }
}

/// Короткий «бип», собранный в памяти: звуковой файл в проекте не нужен.
enum Tone {
    static func wav(frequency: Double, duration: Double, sampleRate: Int = 44_100) -> Data {
        let count = Int(duration * Double(sampleRate))
        let fade = Double(sampleRate) * 0.005
        var samples = Data(capacity: count * 2)
        for i in 0..<count {
            // Плавные края убирают щелчки.
            let envelope = min(1, Double(i) / fade, Double(count - i) / fade)
            let value = sin(2 * .pi * frequency * Double(i) / Double(sampleRate)) * envelope * 0.8
            samples.append(little: Int16(value * Double(Int16.max)))
        }

        var data = Data("RIFF".utf8)
        data.append(little: UInt32(36 + samples.count))
        data.append(Data("WAVEfmt ".utf8))
        data.append(little: UInt32(16))
        data.append(little: UInt16(1)) // PCM
        data.append(little: UInt16(1)) // моно
        data.append(little: UInt32(sampleRate))
        data.append(little: UInt32(sampleRate * 2))
        data.append(little: UInt16(2))
        data.append(little: UInt16(16))
        data.append(Data("data".utf8))
        data.append(little: UInt32(samples.count))
        data.append(samples)
        return data
    }
}

private extension Data {
    mutating func append<T: FixedWidthInteger>(little value: T) {
        Swift.withUnsafeBytes(of: value.littleEndian) { append(contentsOf: $0) }
    }
}
