import SwiftUI
import UIKit

/// Экран поиска одного устройства.
struct SearchView: View {
    @EnvironmentObject private var scanner: BluetoothScanner
    @StateObject private var beacon = Beacon()
    @State var deviceID: UUID
    @AppStorage("sound") private var sound = true
    @AppStorage("vibration") private var vibration = true

    /// После стольких секунд тишины подсказка и сигналы были бы неправдой.
    private let silence: TimeInterval = 5

    var body: some View {
        ScrollView {
            if let device = scanner.target {
                content(device)
            } else {
                ProgressView().padding(.top, 120)
            }
        }
        .navigationTitle(scanner.target?.title ?? "Поиск")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItemGroup(placement: .navigationBarTrailing) {
                Button { sound.toggle() } label: {
                    Image(systemName: sound ? "speaker.wave.2.fill" : "speaker.slash.fill")
                }
                .accessibilityLabel(sound ? "Выключить звук" : "Включить звук")
                Button { vibration.toggle() } label: {
                    Image(systemName: vibration ? "iphone.radiowaves.left.and.right" : "iphone.slash")
                }
                .accessibilityLabel(vibration ? "Выключить вибрацию" : "Включить вибрацию")
            }
        }
        .onAppear {
            scanner.track(deviceID)
            beacon.start()
            UIApplication.shared.isIdleTimerDisabled = true
        }
        .onDisappear {
            scanner.track(nil)
            beacon.stop()
            UIApplication.shared.isIdleTimerDisabled = false
        }
        .onReceive(scanner.$target) { device in
            beacon.sound = sound
            beacon.vibration = vibration
            beacon.proximity = device.flatMap { isHeard($0) ? $0.proximity : nil }
        }
    }

    private func isHeard(_ device: Device) -> Bool {
        Date().timeIntervalSince(device.lastSeen) < silence
    }

    private func content(_ device: Device) -> some View {
        let heard = isHeard(device)
        return VStack(spacing: 20) {
            HintView(trend: heard ? device.signal.trend : nil)

            RadarView(proximity: heard ? device.proximity : nil)
                .frame(maxWidth: 340)
                .padding(.horizontal)

            VStack(spacing: 4) {
                Text(heard ? Proximity.title(device.proximity) : "Нет сигнала")
                    .font(.title2.bold())
                Text("\(Int(device.rssi.rounded())) dBm")
                    .font(.title3.monospacedDigit())
                    .foregroundStyle(.secondary)
                Label("Видели: \(LastSeen.text(device.lastSeen))", systemImage: "clock")
                    .font(.subheadline.monospacedDigit())
                    .foregroundStyle(.secondary)
            }

            if !device.isFresh() { replacements(for: device) }

            modelSection(device)

            Text("Bluetooth показывает силу сигнала, но не направление. Пройдите несколько шагов, подождите 2–3 секунды и следите за подсказкой.")
                .font(.footnote)
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
        }
        .padding()
        .frame(maxWidth: .infinity)
    }

    @ViewBuilder
    private func modelSection(_ device: Device) -> some View {
        switch device.model {
        case .known:
            Label("Модель: \(device.modelTitle ?? "")", systemImage: "checkmark.circle")
        case .waiting:
            HStack { ProgressView(); Text("Определяю модель…") }
        case .unknown, .unavailable:
            VStack(spacing: 6) {
                if device.model == .unavailable {
                    Text("Устройство не сообщило модель").font(.footnote).foregroundStyle(.secondary)
                }
                Button("Определить модель") { scanner.identify([device.id]) }
                    .buttonStyle(.bordered)
                    .disabled(!device.isConnectable)
            }
        }
    }

    @ViewBuilder
    private func replacements(for device: Device) -> some View {
        let candidates = Array(scanner.replacements(for: device).prefix(4))
        if !candidates.isEmpty {
            VStack(alignment: .leading, spacing: 10) {
                Text("Возможно, это оно же").font(.headline)
                Text("iPhone время от времени меняет Bluetooth-адрес и появляется как новое устройство. Эти появились, когда сигнал пропал:")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                ForEach(candidates) { candidate in
                    Button {
                        deviceID = candidate.id
                        scanner.track(candidate.id)
                    } label: {
                        DeviceRow(device: candidate, now: Date())
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding()
            .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 16))
        }
    }
}

/// «Теплее / холоднее». nil означает, что сигнала нет.
struct HintView: View {
    let trend: Trend?

    var body: some View {
        Label(text, systemImage: icon)
            .font(.largeTitle.bold())
            .foregroundStyle(color)
            .animation(.easeInOut(duration: 0.25), value: trend)
    }

    private var text: String {
        switch trend {
        case .warmer: return "Теплее"
        case .colder: return "Холоднее"
        case .steady: return "Без изменений"
        case nil: return "Сигнал пропал"
        }
    }

    private var icon: String {
        switch trend {
        case .warmer: return "flame.fill"
        case .colder: return "snowflake"
        case .steady: return "equal.circle"
        case nil: return "wifi.slash"
        }
    }

    private var color: Color {
        switch trend {
        case .warmer: return .orange
        case .colder: return .cyan
        case .steady, nil: return .secondary
        }
    }
}
