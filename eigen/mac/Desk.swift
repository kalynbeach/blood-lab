import SwiftUI

private let amber = Color(red: 1, green: 0.68, blue: 0.35)
private let ink = Color(white: 0.027)
private let panel = Color(white: 0.075)
private let muted = Color(white: 0.68)
private let mono = Font.custom("DepartureMono-Regular", size: 11)

struct Desk: View {
    private static let mark = Bundle.main.url(forResource: "mark", withExtension: "png")
        .flatMap { NSImage(contentsOf: $0) }
    @Bindable var studio: Studio
    private var r: Recipe { studio.recipe }

    var body: some View {
        HStack(spacing: 0) {
            VStack(spacing: 0) {
                if !studio.focus { header }
                Plate(studio: studio, snapshot: studio.frame, camera: r)
                    .aspectRatio(1, contentMode: .fit)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .overlay {
                        if let frame = studio.frame, studio.current, !frame.hasDetail,
                           frame.complete || studio.paused {
                            if frame.failures == frame.attempted {
                                Text("No matrices solved. Try another order.")
                                    .padding(10).background(panel)
                            } else {
                                Button("No visible detail · Reset view") { studio.recipe.reset() }
                            }
                        }
                    }
                    .help("Drag to pan. Scroll, pinch or double-click to zoom. Press 0 to reset.")
                if !studio.focus { footer }
            }
            .background(ink)
            if !studio.focus {
                Divider()
                VStack(spacing: 0) {
                    HStack {
                        Text("Eigen").font(.custom("Georgia-Italic", size: 29))
                        Spacer()
                        Button { studio.library.toggle() } label: {
                            Label(studio.library ? "Studio" : "Library", systemImage: studio.library ? "slider.horizontal.3" : "square.grid.2x2")
                        }
                        .keyboardShortcut("l")
                    }.padding(.horizontal, 21).frame(height: 64)
                    Divider()
                    ScrollView {
                        if studio.library { library } else { inspector }
                    }
                    Divider()
                    output
                }
                .frame(width: 300)
                .background(panel)
            }
        }
        .overlay(alignment: .topTrailing) {
            if studio.focus {
                Button("Exit focus") { studio.focus = false }.keyboardShortcut(.escape, modifiers: []).padding(12)
            }
        }
        .foregroundStyle(.white)
        .tint(amber)
        .preferredColorScheme(.dark)
        .sheet(isPresented: $studio.saving) {
            VStack(alignment: .leading, spacing: 18) {
                Text("Save recipe").font(.headline)
                TextField(r.title, text: $studio.name).frame(width: 290).onSubmit { save() }
                HStack {
                    Spacer()
                    Button("Cancel") { studio.saving = false }.keyboardShortcut(.cancelAction)
                    Button("Save") { save() }.keyboardShortcut(.defaultAction)
                }
            }.padding(24)
        }
        .alert("Eigen", isPresented: Binding(get: { studio.problem != nil }, set: { if !$0 { studio.problem = nil } })) {
            Button("OK") { studio.problem = nil }
        } message: { Text(studio.problem ?? "") }
    }

    private func save() {
        studio.saving = false
        do { try studio.save(studio.name) } catch { studio.problem = error.localizedDescription }
    }

    private var header: some View {
        HStack(spacing: 12) {
            if let mark = Self.mark { Image(nsImage: mark).resizable().frame(width: 20, height: 20) }
            Menu {
                ForEach(Recipe.presets.indices, id: \.self) { index in
                    let (name, recipe) = Recipe.presets[index]
                    Button("\(name)   ·   \(recipe.title)") { studio.restore(recipe) }
                }
            } label: {
                Text(r.title).font(.system(size: 14, weight: .medium))
            }
            .menuStyle(.borderlessButton).fixedSize().help("Start from a preset")
            Spacer()
            Button { studio.recipe.zoom(0.8) } label: { Image(systemName: "minus") }
                .keyboardShortcut("-").help("Zoom out")
            Text(String(format: "%.2f×", r.home / r.span)).font(mono).monospacedDigit()
            Button { studio.recipe.zoom(1.25) } label: { Image(systemName: "plus") }
                .keyboardShortcut("=").help("Zoom in")
            Button("Reset") { studio.recipe.reset() }.keyboardShortcut("0")
            Divider().frame(height: 14)
            Button { studio.focus = true } label: { Image(systemName: "arrow.up.left.and.arrow.down.right") }
                .keyboardShortcut("f", modifiers: [.command, .shift]).help("Focus on the artwork")
        }
        .buttonStyle(.plain)
        .padding(.horizontal, 24)
        .frame(height: 46)
    }

    private var footer: some View {
        VStack(spacing: 12) {
            HStack(spacing: 10) {
                if let f = studio.frame {
                    Circle().fill(studio.paused ? muted : amber).frame(width: 6, height: 6)
                    Text(f.exact ? "ENUMERATION" : "SAMPLING")
                    Text("\(f.attempted.formatted()) / \(f.total.formatted())").foregroundStyle(.white)
                    if !f.complete {
                        Button(studio.paused ? "Resume" : "Pause") { studio.togglePause() }
                            .keyboardShortcut(.space, modifiers: [])
                    }
                    Spacer()
                    Text("\(f.failures) failed").foregroundStyle(f.failures == 0 ? muted : amber)
                        .help("Matrices whose eigensolver did not converge")
                } else {
                    Text("Preparing distribution")
                    Spacer()
                }
                Text("f64")
            }.frame(height: 24)
            GeometryReader { proxy in
                let progress = studio.frame.map { Double($0.attempted) / Double($0.total) } ?? 0
                Rectangle().fill(Color(white: 0.17))
                    .overlay(alignment: .leading) { Rectangle().fill(amber).frame(width: proxy.size.width * progress) }
            }.frame(height: 2)
        }
        .font(mono).foregroundStyle(muted)
        .padding(.horizontal, 24).padding(.bottom, 18)
    }

    private func section(_ title: String) -> some View {
        Text(title).tracking(1.7).font(mono.weight(.medium)).foregroundStyle(muted)
    }

    private func row<Content: View>(_ title: String, @ViewBuilder content: () -> Content) -> some View {
        HStack {
            Text(title)
            Spacer()
            content()
        }
    }

    private func picker(_ title: String, _ values: [String], _ selection: Binding<Int>) -> some View {
        row(title) {
            Picker(title, selection: selection) {
                ForEach(values.indices, id: \.self) { i in Text(values[i]).tag(i) }
            }.labelsHidden().frame(width: 164, alignment: .trailing)
        }
    }

    private func resetting(_ key: WritableKeyPath<Recipe, Int>) -> Binding<Int> {
        Binding(get: { r[keyPath: key] }, set: { value in
            var next = r
            next[keyPath: key] = value
            next.reset()
            studio.recipe = next
        })
    }

    private var inspector: some View {
        VStack(alignment: .leading, spacing: 15) {
            section("MATRIX")
            picker("Family", Recipe.families, resetting(\.family))
            picker("Entries", Recipe.populations, resetting(\.entries))
            row("Order") {
                Text("\(r.order) × \(r.order)").font(mono)
                Stepper("Order", value: $studio.recipe.order, in: 2...20).labelsHidden()
            }
            picker("Diagonal", ["Free", "Zero"], $studio.recipe.diagonal)
            Text(Recipe.descriptions[r.family]).font(.callout).foregroundStyle(muted)
                .fixedSize(horizontal: false, vertical: true)
            Divider().padding(.vertical, 3)
            section("POPULATION")
            row("Budget") {
                let budget = Binding(get: { r.budget }, set: { studio.recipe.budget = min(500_000, max(1, $0)) })
                TextField("Budget", value: budget, format: .number.grouping(.never))
                    .font(mono).multilineTextAlignment(.trailing).frame(width: 125)
                Menu {
                    ForEach([1000, 10000, 50000, 100000, 250000, 500000], id: \.self) { n in
                        Button(n.formatted()) { studio.recipe.budget = n }
                    }
                } label: { Image(systemName: "chevron.down") }
                .menuIndicator(.hidden).frame(width: 33).help("Choose a matrix budget")
            }
            row("Seed") {
                let seed = Binding(get: { r.seed }, set: { studio.recipe.seed = min(2_147_483_647, max(0, $0)) })
                TextField("Seed", value: seed, format: .number.grouping(.never))
                    .font(mono).multilineTextAlignment(.trailing).frame(width: 125)
                    .disabled(studio.frame?.exact == true)
                Button { studio.recipe.seed = .random(in: 0...2_147_483_647) } label: { Image(systemName: "shuffle") }
                    .disabled(studio.frame?.exact == true).help("New random seed")
            }
            if let frame = studio.frame {
                let radix = [2, 3, 2, 4][r.entries]
                let info = frame.exact ? "Every matrix once" : "Draws with replacement"
                Text("\(radix)^\(frame.freeEntries) matrices · \(info)")
                    .font(.system(size: 11)).foregroundStyle(muted)
            }
            Divider().padding(.vertical, 3)
            section("LIGHT")
            HStack(spacing: 5) {
                ForEach(Recipe.palettes.indices, id: \.self) { i in
                    Button { studio.recipe.palette = i } label: {
                        VStack(spacing: 6) {
                            LinearGradient(colors: ramps[i], startPoint: .leading, endPoint: .trailing)
                                .frame(height: 21)
                                .overlay(Rectangle().strokeBorder(r.palette == i ? .white : .white.opacity(0.15), lineWidth: 1))
                            Text(Recipe.palettes[i]).font(.system(size: 11)).foregroundStyle(r.palette == i ? .white : muted)
                        }
                    }.buttonStyle(.plain).accessibilityAddTraits(r.palette == i ? .isSelected : [])
                }
            }
            Picker("Transfer", selection: $studio.recipe.curve) {
                ForEach(Recipe.transfers.indices, id: \.self) { i in Text(Recipe.transfers[i]).tag(i) }
            }.pickerStyle(.segmented).labelsHidden().frame(maxWidth: .infinity)
            VStack(spacing: 3) {
                row("Exposure") { Text(String(format: "%+.2f EV", r.exposure)).font(mono) }
                Slider(value: $studio.recipe.exposure, in: -4...4, step: 0.05) { Text("Exposure") }.labelsHidden()
            }
            Divider()
            let position = studio.cursor ?? .zero
            Text(String(format: "Re %+.5f   Im %+.5f", r.x + position.x * r.span, r.y + position.y * r.span))
                .font(mono).foregroundStyle(studio.cursor == nil ? muted : amber)
                .help("Coordinates at the pointer, or the center when the pointer leaves")
        }
        .padding(21)
    }

    private var library: some View {
        LazyVStack(alignment: .leading, spacing: 16) {
            HStack {
                Button("Open JSON…") { studio.importRecipe() }
                Button("Export JSON…") { studio.exportRecipe() }
            }
            Divider()
            section("SAVED RECIPES")
            if studio.studies.isEmpty {
                Text("Save a recipe to keep its matrix, view and light here.").foregroundStyle(muted)
            }
            ForEach(studio.studies) { study in
                Button { studio.restore(study.recipe) } label: {
                    HStack(spacing: 13) {
                        if let image = NSImage(data: study.thumbnail) {
                            Image(nsImage: image).resizable().frame(width: 76, height: 76)
                        }
                        VStack(alignment: .leading, spacing: 6) {
                            Text(study.name).lineLimit(2)
                            Text("\(Recipe.families[study.recipe.family]) · \(study.recipe.order)").font(mono).foregroundStyle(muted)
                            Text(study.date, style: .date).font(mono).foregroundStyle(muted)
                        }
                        Spacer(minLength: 0)
                    }.contentShape(Rectangle())
                }.buttonStyle(.plain)
                .contextMenu {
                    Button("Move to Trash", role: .destructive) { studio.trash(study) }
                }
            }
        }.padding(21)
    }

    private var output: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Button { studio.name = ""; studio.saving = true } label: { Label("Save recipe", systemImage: "bookmark") }
                    .disabled(!studio.current).keyboardShortcut("s")
                Spacer()
                if let message = studio.message {
                    Text(message).font(.caption).foregroundStyle(muted).lineLimit(1).help(message)
                }
            }
            HStack {
                Picker("PNG size", selection: $studio.pixels) {
                    ForEach([1024, 2048, 3000, 4096], id: \.self) { size in Text("\(String(size)) × \(String(size))").tag(size) }
                }.labelsHidden()
                Button(studio.exporting ? "Exporting…" : "Export PNG") { studio.chooseDestination() }
                    .buttonStyle(.borderedProminent).keyboardShortcut("e")
                    .disabled(!studio.canExport).help("Export the complete distribution")
            }
        }.padding(19)
    }
}

private let rampStops: [[Int]] = [
    [0x060609, 0x53162b, 0xb73b29, 0xf97936, 0xffcf74, 0xfffbe5],
    [0x05070e, 0x152771, 0x1959ba, 0x14abe0, 0x7af6ea, 0xf0ffff],
    [0x070610, 0x311665, 0x7247c1, 0xcd69dd, 0xffadcb, 0xfff3dc],
    [0x070707, 0x303030, 0x646464, 0x9d9d9d, 0xd6d6d6, 0xffffff],
    [0xf5efdf, 0xd0c3ad, 0x8f8a7d, 0x4f5758, 0x1d2b3b, 0x040712],
]

private func swatch(_ rgb: Int) -> Color {
    let red = Double(rgb >> 16) / 255
    let green = Double(rgb >> 8 & 255) / 255
    let blue = Double(rgb & 255) / 255
    return Color(red: red, green: green, blue: blue)
}

private let ramps = rampStops.map { $0.map(swatch) }
