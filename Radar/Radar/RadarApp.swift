import SwiftUI

@main
struct RadarApp: App {
    @StateObject private var scanner = BluetoothScanner()

    var body: some Scene {
        WindowGroup {
            DeviceListView()
                .environmentObject(scanner)
                .preferredColorScheme(.dark)
        }
    }
}
