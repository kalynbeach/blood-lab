import AppKit
import SwiftUI

struct Catalog: Decodable {
    let root: String
    let sets: [Document]
    let audio: [String]
    let uses: [Usage]
    let report: Report
    struct Report: Decodable {
        let parsed, reused, removed: Int
        let issues: [Issue]
    }
    struct Issue: Decodable {
        let path, reason: String
    }
}

struct Document: Decodable {
    let path, project, stamp: String
    let modified: Int64
    var saved: String {
        Date(timeIntervalSince1970: Double(modified)).formatted(date: .abbreviated, time: .shortened)
    }
    let song: Song
    var title: String { ((path as NSString).lastPathComponent as NSString).deletingPathExtension }

    func restoredTrack(from previous: Document, at position: Int) -> Int {
        guard previous.song.tracks.indices.contains(position) else { return 0 }
        if stamp == previous.stamp { return position }
        let old = previous.song.tracks[position]
        func matches(_ candidate: Track) -> Bool {
            if old.kind == "main" { return candidate.kind == "main" }
            return !old.id.isEmpty && candidate.id == old.id
        }
        let indices = song.tracks.indices.filter { matches(song.tracks[$0]) }
        guard indices.count == 1, previous.song.tracks.filter(matches).count == 1 else { return 0 }
        return indices[0]
    }

    struct Song: Decodable {
        let creator: String
        let tempo: Double
        let tracks: [Track]
    }
}

struct Track: Decodable {
    let id, name, kind, parent: String
    let devices: [Device]
    let clips: [Clip]
    struct Device: Decodable {
        let name, kind, patch: String
        let depth: Int
    }
    struct Clip: Decodable {
        let name, kind, lane: String
        let start, end: Double
        let slot: Int
    }
}

struct Usage: Codable, Equatable {
    let name, path, state, evidence, setPath, track, trackId, context, relative, absolute: String
    let candidates: [String]
    let trackIndex: Int
}

struct Change: Codable {
    let track, field, before, after: String
}

enum Engine {
    struct Failure: LocalizedError {
        var errorDescription: String?
        init(_ message: String) { errorDescription = message }
    }

    static func read<T: Decodable>(_ args: [String]) throws -> T {
        guard let url = Bundle.main.url(forAuxiliaryExecutable: "archive-engine") else {
            throw Failure("The Archive engine is missing from the app bundle.")
        }
        let process = Process()
        let output = Pipe()
        let errors = Pipe()
        process.executableURL = url
        process.arguments = ["--json"] + args
        process.standardOutput = output
        process.standardError = errors
        try process.run()
        let data = output.fileHandleForReading.readDataToEndOfFile()
        let reason = errors.fileHandleForReading.readDataToEndOfFile()
        process.waitUntilExit()
        guard process.terminationStatus == 0 || process.terminationStatus == 3 else {
            throw Failure(String(decoding: reason, as: UTF8.self).trimmingCharacters(in: .whitespacesAndNewlines))
        }
        return try JSONDecoder().decode(T.self, from: data)
    }
}

enum SectionMode: String, CaseIterable {
    case sets = "Sets", samples = "Samples", issues = "Issues"
}

@MainActor
final class Library: ObservableObject {
    @Published var catalog: Catalog? {
        didSet {
            byFile = Dictionary(grouping: catalog?.uses.filter { !$0.path.isEmpty } ?? [], by: \.path)
        }
    }
    private(set) var byFile: [String: [Usage]] = [:]
    @Published var mode = SectionMode.sets
    @Published var query = ""
    @Published var selected = ""
    @Published var sample = ""
    @Published var track = 0
    @Published var baseline = ""
    @Published var changes: [Change]?
    @Published var busy = false
    @Published var error: String?
    @Published var searchID = 0

    var document: Document? { catalog?.sets.first { $0.path == selected } }
    var uses: [Usage] { byFile[sample] ?? [] }
    var possible: [Usage] { catalog?.uses.filter { $0.candidates.contains(sample) } ?? [] }
    var issues: [Usage] { catalog?.uses.filter { $0.state != "resolved" } ?? [] }
    var currentTrack: Track? {
        guard let tracks = document?.song.tracks, tracks.indices.contains(track) else { return nil }
        return tracks[track]
    }
    var references: [Usage] {
        catalog?.uses.filter { $0.setPath == selected && $0.trackIndex == track } ?? []
    }
    var paths: [String] {
        guard let catalog else { return [] }
        if mode == .samples {
            return catalog.audio.filter { query.isEmpty || $0.localizedCaseInsensitiveContains(query) }
        }
        return catalog.sets.filter { doc in
            query.isEmpty || doc.path.localizedCaseInsensitiveContains(query) || doc.song.tracks.contains { t in
                t.name.localizedCaseInsensitiveContains(query) || t.devices.contains {
                    $0.name.localizedCaseInsensitiveContains(query) || $0.kind.localizedCaseInsensitiveContains(query)
                }
            }
        }.map(\.path)
    }

    func browse(_ next: SectionMode) {
        mode = next
        query = ""
        changes = nil
        if next == .samples { pick(sample.isEmpty ? paths.first ?? "" : sample) }
        else if document == nil { select(catalog?.sets.first?.path ?? "") }
    }

    func select(_ path: String, hit: Usage? = nil) {
        selected = path
        changes = nil
        track = hit?.trackIndex ?? 0
        guard let doc = document else { baseline = ""; return }
        baseline = catalog?.sets.filter {
            $0.project == doc.project && ($0.modified, $0.path) < (doc.modified, doc.path)
        }.max { ($0.modified, $0.path) < ($1.modified, $1.path) }?.path ?? ""
    }

    func pick(_ path: String) {
        sample = path
        changes = nil
        let matches = uses.filter { $0.setPath == selected }
        if let hit = matches.first(where: { $0.trackIndex == track }) ?? matches.first ?? uses.first {
            select(hit.setPath, hit: hit)
        } else { select("") }
    }

    func step(_ offset: Int) {
        let list = paths
        guard mode != .issues, !list.isEmpty else { return }
        let index = list.firstIndex(of: mode == .sets ? selected : sample) ?? (offset > 0 ? -1 : list.count)
        guard list.indices.contains(index + offset) else { return }
        let path = list[index + offset]
        if mode == .sets { select(path) } else { pick(path) }
    }

    func load(_ args: [String]) async {
        guard !busy else { return }
        busy = true
        error = nil
        defer { busy = false }
        do {
            let snapshot: Catalog = try await Task.detached { try Engine.read(args) }.value
            let sameRoot = snapshot.root == catalog?.root
            let previous = sameRoot ? document : nil
            let position = track
            let prior = baseline
            catalog = snapshot
            if !sameRoot { query = "" }
            if !sameRoot || !snapshot.audio.contains(sample) { sample = "" }
            if let previous, let refreshed = document {
                select(refreshed.path)
                track = refreshed.restoredTrack(from: previous, at: position)
            } else {
                select(snapshot.sets.first?.path ?? "")
            }
            if mode == .samples { pick(sample.isEmpty ? snapshot.audio.first ?? "" : sample) }
            if selected == previous?.path, snapshot.sets.contains(where: { $0.path == prior }) { baseline = prior }
        } catch { self.error = error.localizedDescription }
    }

    func compare() async {
        guard !busy, let document, let prior = catalog?.sets.first(where: { $0.path == baseline }) else { return }
        let args = ["compare", prior.path, document.path, "--expect", prior.stamp, document.stamp]
        busy = true
        changes = nil
        error = nil
        defer { busy = false }
        do {
            let result: [Change] = try await Task.detached { try Engine.read(args) }.value
            if selected == args[2] && baseline == args[1] { changes = result }
        } catch { self.error = error.localizedDescription }
    }

    func choose(folder: Bool) {
        let panel = NSOpenPanel()
        panel.canChooseDirectories = folder
        panel.canChooseFiles = !folder
        panel.resolvesAliases = false
        panel.prompt = folder ? "Index Folder" : "Find Uses"
        panel.message = folder ? "Choose a project or a folder of projects. This replaces the current index." : "Choose a sample in the indexed folder."
        if !folder, let root = catalog?.root { panel.directoryURL = URL(fileURLWithPath: root) }
        guard panel.runModal() == .OK, let url = panel.url else { return }
        if folder { Task { await load(["scan", url.path]) } }
        else if let db = catalog, let path = db.audio.first(where: { db.root + "/" + $0 == url.path }) {
            sample = path
            browse(.samples)
        } else { error = "This file is outside the index. Check the folder or rescan." }
    }
}
