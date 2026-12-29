import SwiftUI
import UIKit

struct DeviceListView: View {
    @EnvironmentObject private var scanner: BluetoothScanner
    @AppStorage("onlyApple") private var onlyApple = false
    @State private var path: [UUID] = []

    var body: some View {
        NavigationStack(path: $path) {
            Group {
                if let problem = BluetoothProblem(state: scanner.state) {
                    ProblemView(problem: problem)
                } else {
                    list
                }
            }
            .navigationTitle("Радар")
            .navigationDestination(for: UUID.self) { SearchView(deviceID: $0) }
        }
        #if DEBUG
        .onAppear { if DemoData.opensSearch { path = [DemoData.targetID] } }
        #endif
    }

    private var list: some View {
        let now = Date()
        let shown = scanner.devices.filter { !onlyApple || $0.isApple }
        let fresh = shown.filter { $0.isFresh(now: now) }
        let gone = shown.filter { !$0.isFresh(now: now) }.sorted { $0.lastSeen > $1.lastSeen }

        return List {
            Section {
                Toggle("Только похожие на Apple", isOn: $onlyApple)
                Button {
                    scanner.identify(scanner.identifiable)
                } label: {
                    HStack {
                        Label(scanner.isIdentifying ? "Определяю модели…" : "Определить модели",
                              systemImage: "questionmark.circle")
                        if scanner.isIdentifying {
                            Spacer()
                            ProgressView()
                        }
                    }
                }
                .disabled(scanner.isIdentifying || scanner.identifiable.isEmpty)
            } footer: {
                Text("iPhone обычно не сообщает своё имя. Кнопка спросит модель у каждого безымянного устройства рядом. Если нужного нет, выключите фильтр.")
            }

            Section("Рядом: \(fresh.count)") {
                if fresh.isEmpty {
                    HStack(spacing: 12) {
                        ProgressView()
                        Text("Слушаю эфир…").foregroundStyle(.secondary)
                    }
                }
                ForEach(fresh) { row($0, now: now) }
            }

            if !gone.isEmpty {
                Section("Сигнал пропал") {
                    ForEach(gone) { row($0, now: now) }
                }
            }
        }
    }

    private func row(_ device: Device, now: Date) -> some View {
        NavigationLink(value: device.id) { DeviceRow(device: device, now: now) }
    }
}

struct DeviceRow: View {
    let device: Device
    let now: Date

    var body: some View {
        let fresh = device.isFresh(now: now)
        HStack(spacing: 12) {
            Image(systemName: device.icon)
                .font(.title3)
                .frame(width: 32)
                .foregroundStyle(fresh ? Heat.color(device.proximity) : .secondary)
            VStack(alignment: .leading, spacing: 2) {
                Text(device.title).font(.headline).lineLimit(1)
                Text(details).font(.caption).foregroundStyle(.secondary).lineLimit(1)
            }
            Spacer()
            VStack(alignment: .trailing, spacing: 2) {
                Text("\(Int(device.rssi.rounded())) dBm")
                    .font(.subheadline.monospacedDigit())
                    .foregroundStyle(fresh ? Heat.color(device.proximity) : .secondary)
                Text(LastSeen.text(device.lastSeen, now: now))
                    .font(.caption.monospacedDigit())
                    .foregroundStyle(.secondary)
            }
        }
        .accessibilityElement(children: .combine)
    }

    private var details: String {
        var parts: [String] = []
        if let model = device.modelTitle, model != device.title { parts.append(model) }
        switch device.model {
        case .waiting: parts.append("определяю модель…")
        case .unavailable: parts.append("модель не отвечает")
        default: break
        }
        parts.append("ID \(device.shortID)")
        return parts.joined(separator: " · ")
    }
}

enum Heat {
    /// От холодного синего к горячему красному.
    static func color(_ proximity: Double) -> Color {
        Color(hue: 0.58 * (1 - proximity), saturation: 0.8, brightness: 1)
    }
}
