import AppKit
import Observation

struct Study: Codable, Identifiable {
    let id: UUID
    let name: String
    let recipe: Recipe
    let thumbnail: Data
    let date: Date

    static func load(_ directory: URL) throws -> (studies: [Study], skipped: Int) {
        let urls = try FileManager.default.contentsOfDirectory(at: directory, includingPropertiesForKeys: nil)
            .filter { $0.pathExtension == "json" }
        let studies = urls.compactMap { url -> Study? in
            guard let study = try? JSONDecoder().decode(Study.self, from: Data(contentsOf: url)),
                  study.recipe.valid, url.lastPathComponent == study.id.uuidString + ".json" else { return nil }
            return study
        }.sorted { $0.date > $1.date }
        return (studies, urls.count - studies.count)
    }
}

@MainActor @Observable final class Studio {
    let renderer = Renderer()
    let directory: URL
    private var work: Task<Void, Never>?
    var recipe = Recipe() {
        didSet {
            if oldValue != recipe {
                if !recipe.samePopulation(oldValue) {
                    paused = false
                    frame = nil
                }
                render()
            }
        }
    }
    var frame: Frame?
    var paused = false
    var library = false
    var focus = false
    var cursor: CGPoint?
    var saving = false
    var name = ""
    var studies = [Study]()
    var pixels = 3000
    var exporting = false
    var message: String?
    var problem: String?

    init(directory: URL) {
        self.directory = directory
        do {
            try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
            let saved = try Study.load(directory)
            studies = saved.studies
            if saved.skipped > 0 { problem = "Skipped \(saved.skipped) unreadable library files." }
        } catch { problem = error.localizedDescription }
    }

    var current: Bool { frame?.recipe == recipe }
    var canExport: Bool {
        guard let frame else { return false }
        return current && frame.complete && frame.hasDetail && frame.failures < frame.total && !exporting
    }

    func render() {
        work?.cancel()
        message = nil
        work = Task {
            do {
                repeat {
                    let next = try await renderer.next(recipe, paused: paused)
                    try Task.checkCancellation()
                    frame = next
                    if next.complete { paused = false }
                    if next.complete || paused { return }
                } while !Task.isCancelled
            } catch is CancellationError {
            } catch {
                if !Task.isCancelled { problem = error.localizedDescription }
            }
        }
    }

    func togglePause() {
        guard frame?.complete != true else { return }
        paused.toggle()
        render()
    }

    func save(_ name: String) throws {
        guard current, let image = frame?.image,
              let context = CGContext(data: nil, width: 160, height: 160, bitsPerComponent: 8, bytesPerRow: 0,
                                    space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)
        else { throw StudioError.image }
        context.interpolationQuality = .high
        context.draw(image, in: CGRect(x: 0, y: 0, width: 160, height: 160))
        guard let thumbnail = context.makeImage() else { throw StudioError.image }
        let title = name.trimmingCharacters(in: .whitespacesAndNewlines)
        let study = try Study(id: UUID(), name: title.isEmpty ? recipe.title : title, recipe: recipe,
                              thumbnail: png(thumbnail), date: Date())
        let url = directory.appendingPathComponent(study.id.uuidString + ".json")
        try JSONEncoder().encode(study).write(to: url, options: .atomic)
        studies.insert(study, at: 0)
        message = "Saved to library"
    }

    func trash(_ study: Study) {
        let url = directory.appendingPathComponent(study.id.uuidString + ".json")
        do {
            try FileManager.default.trashItem(at: url, resultingItemURL: nil)
            studies.removeAll { $0.id == study.id }
            message = "Moved to Trash"
        } catch { problem = error.localizedDescription }
    }

    func restore(_ next: Recipe) {
        library = false
        if recipe == next {
            if paused { togglePause() }
        } else {
            paused = false
            recipe = next
        }
    }

    func openRecipe(_ url: URL) throws {
        let data = try Data(contentsOf: url)
        guard let next = try? JSONDecoder().decode(Recipe.self, from: data), next.valid
        else { throw StudioError.library }
        restore(next)
    }

    func importRecipe() {
        let panel = NSOpenPanel()
        panel.allowedContentTypes = [.json]
        if panel.runModal() == .OK, let url = panel.url {
            do { try openRecipe(url) } catch { problem = error.localizedDescription }
        }
    }

    func exportRecipe() {
        let panel = NSSavePanel()
        panel.nameFieldStringValue = "Eigen-\(Recipe.families[recipe.family])-\(recipe.seed).json"
        panel.allowedContentTypes = [.json]
        if panel.runModal() == .OK, let url = panel.url {
            do {
                try JSONEncoder().encode(recipe).write(to: url, options: .atomic)
                message = "Exported recipe"
            } catch { problem = error.localizedDescription }
        }
    }

    func export(to url: URL) async throws {
        exporting = true
        defer { exporting = false }
        try await renderer.export(recipe, pixels: pixels, to: url)
        message = "Exported \(url.lastPathComponent)"
    }

    func chooseDestination() {
        guard canExport else { return }
        let panel = NSSavePanel()
        panel.nameFieldStringValue = "Eigen-\(Recipe.families[recipe.family])-\(recipe.seed).png"
        panel.allowedContentTypes = [.png]
        panel.canCreateDirectories = true
        if panel.runModal() == .OK, let url = panel.url {
            Task {
                do { try await export(to: url) }
                catch { problem = error.localizedDescription }
            }
        }
    }
}
