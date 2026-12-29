import Combine
import CoreBluetooth
import Foundation

/// Сканирует эфир BLE и хранит всё, что удалось услышать.
/// Все вызовы CoreBluetooth приходят на главный поток, поэтому блокировки не нужны.
final class BluetoothScanner: NSObject, ObservableObject {
    /// Список для главного экрана, от сильного сигнала к слабому.
    @Published private(set) var devices: [Device] = []
    /// Устройство, открытое на экране поиска. Обновляется чаще списка.
    @Published private(set) var target: Device?
    @Published private(set) var state: CBManagerState = .unknown
    @Published private(set) var isIdentifying = false

    private var central: CBCentralManager?
    private var known: [UUID: Device] = [:]
    private var peripherals: [UUID: CBPeripheral] = [:]
    private var targetID: UUID?
    private var timer: Timer?
    private var ticks = 0

    private var identifyQueue: [UUID] = []
    private var identifying: UUID?
    private var identifyDeadline: Date?

    private static let deviceInformation = CBUUID(string: "180A")
    private static let modelNumber = CBUUID(string: "2A24")
    private static let appleCompanyID: [UInt8] = [0x4C, 0x00]
    private static let forgetAfter: TimeInterval = 3600

    override init() {
        super.init()
        #if DEBUG
        if DemoData.isEnabled {
            state = .poweredOn
            DemoData.start(on: self)
        } else {
            central = CBCentralManager(delegate: self, queue: .main)
        }
        #else
        central = CBCentralManager(delegate: self, queue: .main)
        #endif

        let timer = Timer(timeInterval: 0.25, repeats: true) { [weak self] _ in self?.tick() }
        // .common — чтобы экран обновлялся и во время прокрутки списка.
        RunLoop.main.add(timer, forMode: .common)
        self.timer = timer
    }

    // MARK: - Для интерфейса

    func track(_ id: UUID?) {
        targetID = id
        target = id.flatMap { known[$0] }
    }

    /// iPhone примерно раз в 15 минут меняет Bluetooth-адрес и выглядит новым устройством.
    /// Возвращает тех, кто появился примерно тогда, когда цель пропала.
    func replacements(for device: Device, now: Date = Date()) -> [Device] {
        known.values
            .filter {
                $0.id != device.id
                    && $0.isApple == device.isApple
                    && $0.isFresh(now: now)
                    && $0.firstSeen > device.lastSeen.addingTimeInterval(-5)
            }
            .sorted { abs($0.rssi - device.rssi) < abs($1.rssi - device.rssi) }
    }

    /// Спрашивает у устройств модель через стандартный сервис Device Information.
    func identify(_ ids: [UUID]) {
        for id in ids where peripherals[id] != nil && id != identifying && !identifyQueue.contains(id) {
            known[id]?.model = .waiting
            identifyQueue.append(id)
        }
        identifyNext()
        publish()
    }

    /// Безымянные и похожие на Apple устройства, у которых модель ещё не спрашивали, начиная с ближайших.
    var identifiable: [UUID] {
        devices
            .filter { ($0.isApple || $0.name == nil) && $0.isConnectable && $0.model == .unknown && $0.isFresh() }
            .map(\.id)
    }

    // MARK: - Приём пакетов

    /// iOS может скрывать от приложений данные производителя у техники Apple. Тогда остаётся
    /// косвенный признак: имени нет, подключиться можно, а мощность передатчика указана.
    static func looksLikeApple(name: String?, manufacturer: Data?, isConnectable: Bool, hasTxPower: Bool) -> Bool {
        if let manufacturer { return Array(manufacturer.prefix(2)) == appleCompanyID }
        if let name { return name.contains("iPhone") || name.contains("iPad") || name.contains("Mac") }
        return isConnectable && hasTxPower
    }

    func ingest(id: UUID, name: String?, rssi: Int, isApple: Bool, isConnectable: Bool, at time: Date = Date()) {
        guard SignalFilter.isValid(rssi) else { return }
        var device = known[id] ?? Device(id: id, firstSeen: time, lastSeen: time)
        if let name, !name.isEmpty { device.name = name }
        // Данные производителя есть не в каждом пакете, поэтому признаки только накапливаем.
        device.isApple = device.isApple || isApple
        device.isConnectable = device.isConnectable || isConnectable
        device.signal.add(rssi, at: time)
        device.lastSeen = time
        known[id] = device
    }

    private func tick() {
        ticks += 1
        if let identifyDeadline, Date() > identifyDeadline { finishIdentifying(model: nil) }
        if let targetID { target = known[targetID] }
        // Список обновляем реже, чтобы строки не прыгали под пальцем.
        if ticks % 6 == 0 || devices.isEmpty { publish() }
    }

    private func publish() {
        let now = Date()
        for (id, device) in known
        where now.timeIntervalSince(device.lastSeen) > Self.forgetAfter && id != targetID && id != identifying {
            known[id] = nil
            peripherals[id] = nil
        }
        let sorted = known.values.sorted {
            $0.rssi == $1.rssi ? $0.id.uuidString < $1.id.uuidString : $0.rssi > $1.rssi
        }
        if !(sorted.isEmpty && devices.isEmpty) { devices = sorted }
    }

    // MARK: - Определение модели

    private func identifyNext() {
        guard identifying == nil else { return }
        guard let central, central.state == .poweredOn, !identifyQueue.isEmpty else {
            if isIdentifying { isIdentifying = false }
            return
        }
        let id = identifyQueue.removeFirst()
        guard let peripheral = peripherals[id] else { return identifyNext() }
        isIdentifying = true
        identifying = id
        identifyDeadline = Date().addingTimeInterval(6)
        peripheral.delegate = self
        central.connect(peripheral)
    }

    private func finishIdentifying(model: String?) {
        guard let id = identifying else { return }
        identifying = nil
        identifyDeadline = nil
        known[id]?.model = model.map(ModelState.known) ?? .unavailable
        if let peripheral = peripherals[id], central?.state == .poweredOn {
            central?.cancelPeripheralConnection(peripheral)
        }
        identifyNext()
        publish()
    }

    private func resetIdentifying() {
        for id in identifyQueue + [identifying].compactMap({ $0 }) { known[id]?.model = .unknown }
        identifyQueue = []
        identifying = nil
        identifyDeadline = nil
        isIdentifying = false
    }
}

// MARK: - CBCentralManagerDelegate

extension BluetoothScanner: CBCentralManagerDelegate {
    func centralManagerDidUpdateState(_ central: CBCentralManager) {
        state = central.state
        guard central.state == .poweredOn else {
            resetIdentifying()
            return
        }
        // Дубликаты нужны: без них RSSI пришёл бы для каждого устройства только один раз.
        central.scanForPeripherals(withServices: nil, options: [CBCentralManagerScanOptionAllowDuplicatesKey: true])
    }

    func centralManager(_ central: CBCentralManager, didDiscover peripheral: CBPeripheral,
                        advertisementData: [String: Any], rssi RSSI: NSNumber) {
        let manufacturer = advertisementData[CBAdvertisementDataManufacturerDataKey] as? Data
        let connectable = advertisementData[CBAdvertisementDataIsConnectable] as? NSNumber
        let name = advertisementData[CBAdvertisementDataLocalNameKey] as? String ?? peripheral.name
        let isConnectable = connectable?.boolValue ?? false
        peripherals[peripheral.identifier] = peripheral
        ingest(
            id: peripheral.identifier,
            name: name,
            rssi: RSSI.intValue,
            isApple: Self.looksLikeApple(
                name: name, manufacturer: manufacturer, isConnectable: isConnectable,
                hasTxPower: advertisementData[CBAdvertisementDataTxPowerLevelKey] != nil),
            isConnectable: isConnectable
        )
    }

    func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) {
        guard peripheral.identifier == identifying else {
            central.cancelPeripheralConnection(peripheral)
            return
        }
        peripheral.discoverServices([Self.deviceInformation])
    }

    func centralManager(_ central: CBCentralManager, didFailToConnect peripheral: CBPeripheral, error: Error?) {
        if peripheral.identifier == identifying { finishIdentifying(model: nil) }
    }

    func centralManager(_ central: CBCentralManager, didDisconnectPeripheral peripheral: CBPeripheral, error: Error?) {
        if peripheral.identifier == identifying { finishIdentifying(model: nil) }
    }
}

// MARK: - CBPeripheralDelegate

extension BluetoothScanner: CBPeripheralDelegate {
    func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
        guard peripheral.identifier == identifying else { return }
        guard let service = peripheral.services?.first(where: { $0.uuid == Self.deviceInformation }) else {
            return finishIdentifying(model: nil)
        }
        peripheral.discoverCharacteristics([Self.modelNumber], for: service)
    }

    func peripheral(_ peripheral: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
        guard peripheral.identifier == identifying else { return }
        guard let model = service.characteristics?.first(where: { $0.uuid == Self.modelNumber }) else {
            return finishIdentifying(model: nil)
        }
        peripheral.readValue(for: model)
    }

    func peripheral(_ peripheral: CBPeripheral, didUpdateValueFor characteristic: CBCharacteristic, error: Error?) {
        guard peripheral.identifier == identifying, characteristic.uuid == Self.modelNumber else { return }
        let text = characteristic.value
            .flatMap { String(data: $0, encoding: .utf8) }?
            .trimmingCharacters(in: CharacterSet(charactersIn: "\0").union(.whitespacesAndNewlines))
        finishIdentifying(model: text?.isEmpty == false ? text : nil)
    }
}
