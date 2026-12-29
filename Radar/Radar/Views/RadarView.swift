import SwiftUI

/// Круг-радар: чем ближе устройство, тем больше и «горячее» пятно в центре.
/// Направление намеренно не рисуется: по Bluetooth его узнать нельзя.
struct RadarView: View {
    /// nil — сигнала нет.
    let proximity: Double?

    var body: some View {
        let color = proximity.map(Heat.color) ?? .gray
        ZStack {
            ForEach(1..<5) { ring in
                Circle()
                    .stroke(color.opacity(0.35), lineWidth: 1)
                    .scaleEffect(Double(ring) / 4)
            }

            if let proximity {
                TimelineView(.animation) { timeline in
                    let seconds = timeline.date.timeIntervalSinceReferenceDate
                    Circle()
                        .fill(AngularGradient(colors: [color.opacity(0), color.opacity(0.45)], center: .center))
                        .rotationEffect(.degrees(seconds.truncatingRemainder(dividingBy: 3) * 120))
                }

                Circle()
                    .fill(RadialGradient(colors: [color, color.opacity(0.25)],
                                         center: .center, startRadius: 0, endRadius: 170))
                    .scaleEffect(0.2 + 0.75 * proximity)
                    .animation(.easeOut(duration: 0.4), value: proximity)

                Text("\(Int((proximity * 100).rounded()))%")
                    .font(.system(size: 44, weight: .heavy, design: .rounded).monospacedDigit())
                    .foregroundStyle(.white)
                    .shadow(color: .black.opacity(0.6), radius: 4)
            } else {
                Image(systemName: "questionmark")
                    .font(.system(size: 56, weight: .bold))
                    .foregroundStyle(.secondary)
            }
        }
        .aspectRatio(1, contentMode: .fit)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(proximity.map { "Близость \(Int(($0 * 100).rounded())) процентов" } ?? "Нет сигнала")
    }
}
