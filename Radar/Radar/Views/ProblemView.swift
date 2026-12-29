import CoreBluetooth
import SwiftUI
import UIKit

enum BluetoothProblem {
    case off, denied, unsupported

    init?(state: CBManagerState) {
        switch state {
        case .poweredOff: self = .off
        case .unauthorized: self = .denied
        case .unsupported: self = .unsupported
        default: return nil
        }
    }

    var title: String {
        switch self {
        case .off: return "Bluetooth выключен"
        case .denied: return "Нет доступа к Bluetooth"
        case .unsupported: return "Bluetooth недоступен"
        }
    }

    var message: String {
        switch self {
        case .off: return "Включите Bluetooth в Настройках, и поиск начнётся сам."
        case .denied: return "Разрешите «Радару» доступ к Bluetooth в настройках приложения."
        case .unsupported: return "На этом устройстве нет Bluetooth LE. В симуляторе он тоже не работает."
        }
    }
}

struct ProblemView: View {
    let problem: BluetoothProblem

    var body: some View {
        VStack(spacing: 16) {
            Image(systemName: "antenna.radiowaves.left.and.right.slash")
                .font(.system(size: 56))
                .foregroundStyle(.secondary)
            Text(problem.title).font(.title2.bold())
            Text(problem.message)
                .multilineTextAlignment(.center)
                .foregroundStyle(.secondary)
            if problem == .denied {
                Button("Открыть настройки") {
                    if let url = URL(string: UIApplication.openSettingsURLString) {
                        UIApplication.shared.open(url)
                    }
                }
                .buttonStyle(.borderedProminent)
            }
        }
        .padding(32)
    }
}
