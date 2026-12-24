import Foundation

struct Failure: LocalizedError {
    let errorDescription: String?
    init(_ message: String) { errorDescription = message }
}

struct Layout: Decodable {
    struct Dial: Decodable { let name: String, low, high: Int }
    struct Format: Decodable { let width, height: Int }
    let formats: [Format]
    let dials: [Dial], presets, sources, blends: [String]
}

struct Patch: Decodable {
    struct Route: Decodable { var target: UInt32, depth, rate: Int32 }
    let source, blend: UInt32, values: [Int32], routes: [Route]
}

final class Engine {
    let id = feedback_create()
    let layout: Layout
    let shader: String
    init() throws {
        guard id != 0 else { throw Failure("Cannot create the feedback engine.") }
        var bytes = [UInt8](repeating: 0, count: 16384)
        let count = Int(feedback_layout(&bytes, 16384))
        layout = try JSONDecoder().decode(Layout.self, from: Data(bytes.prefix(count)))
        let size = Int(feedback_program(true, &bytes, 16384))
        shader = String(decoding: bytes.prefix(size), as: UTF8.self)
    }
    deinit { feedback_destroy(id) }
    func save() -> Data {
        var bytes = [UInt8](repeating: 0, count: 4096)
        let size = Int(feedback_save(id, &bytes, 4096))
        return Data(bytes.prefix(size))
    }
    func load(_ data: Data) -> Bool {
        data.withUnsafeBytes { feedback_load(id, $0.bindMemory(to: UInt8.self).baseAddress, data.count) }
    }
    func patch() throws -> Patch { try JSONDecoder().decode(Patch.self, from: save()) }
}
