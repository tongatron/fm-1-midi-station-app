import Foundation
import SwiftUI
import CoreMIDI
import AppKit
import UniformTypeIdentifiers

@main
struct FM1MidiStationApp: App {
    var body: some Scene {
        WindowGroup("FM-1 MIDI Station") {
            ContentView()
                .frame(minWidth: 1100, minHeight: 700)
        }
        .defaultSize(width: 1280, height: 780)
        .windowResizability(.contentSize)
    }
}

struct MIDIDestination: Identifiable, Hashable {
    let id: MIDIEndpointRef
    let name: String
}

@MainActor
final class MIDIManager: ObservableObject {
    @Published var destinations: [MIDIDestination] = []
    @Published var selectedID: MIDIEndpointRef?
    @Published var errorMessage: String?

    private var client = MIDIClientRef()
    private var outputPort = MIDIPortRef()

    init() {
        let clientStatus = MIDIClientCreate("FM-1 MIDI Station" as CFString, nil, nil, &client)
        let portStatus = MIDIOutputPortCreate(client, "FM-1 Output" as CFString, &outputPort)
        if clientStatus != noErr || portStatus != noErr {
            errorMessage = "CoreMIDI non disponibile (client \(clientStatus), porta \(portStatus))."
        }
        refresh()
    }

    func refresh() {
        var found: [MIDIDestination] = []
        for index in 0..<MIDIGetNumberOfDestinations() {
            let endpoint = MIDIGetDestination(index)
            guard endpoint != 0 else { continue }
            found.append(MIDIDestination(id: endpoint, name: name(of: endpoint)))
        }
        destinations = found
        if selectedID == nil || !found.contains(where: { $0.id == selectedID }) {
            selectedID = found.first(where: { $0.name.localizedCaseInsensitiveContains("FM-1") })?.id ?? found.first?.id
        }
    }

    func send(_ bytes: [UInt8]) {
        guard let selectedID, outputPort != 0 else { return }
        var packetList = MIDIPacketList()
        let packet = MIDIPacketListInit(&packetList)
        var data = bytes
        _ = data.withUnsafeMutableBufferPointer { buffer in
            MIDIPacketListAdd(&packetList, 1024, packet, 0, buffer.count, buffer.baseAddress!)
        }
        let status = MIDISend(outputPort, selectedID, &packetList)
        if status != noErr { errorMessage = "Invio MIDI fallito: \(status)." }
    }

    private func name(of endpoint: MIDIEndpointRef) -> String {
        var value: Unmanaged<CFString>?
        if MIDIObjectGetStringProperty(endpoint, kMIDIPropertyName, &value) == noErr,
           let value {
            return value.takeUnretainedValue() as String
        }
        return "MIDI Endpoint \(endpoint)"
    }
}

struct ContentView: View {
    @StateObject private var midi = MIDIManager()
    @StateObject private var midiLibrary = MIDILibrary()
    @State private var velocity = 100.0
    @State private var noteChannel = 1.0
    @State private var fxChannel = 2.0
    @State private var keyboardBase = 48
    @State private var root = 0
    @State private var scale = ScaleMode.chromatic
    @State private var chordMode = false
    @State private var sustain = false
    @State private var ccNumber = 1.0
    @State private var ccValue = 64.0
    @State private var fxValues: [Int: Double] = [
        0: 0, 1: 0, 2: 64, 3: 0, 4: 0, 5: 0, 6: 50, 7: 25,
        8: 0, 9: 50, 10: 50, 11: 25, 12: 0, 13: 50, 14: 50, 15: 50,
        16: 0, 17: 50, 18: 50, 19: 25, 20: 0, 21: 50, 22: 50, 23: 25
    ]
    @State private var activeNotes: Set<Int> = []
    @State private var midiSequence: MIDISequence?
    @State private var showMIDIImporter = false
    @State private var selectedFileID: UUID?
    @State private var pendingDeleteID: UUID?
    @State private var showDeleteConfirmation = false
    @State private var isPlayingMIDI = false
    @State private var midiPlaybackTask: Task<Void, Never>?
    @State private var keyDownMonitor: Any?
    @State private var isDarkTheme = true
    @State private var tempo = 112.0
    @State private var isSequencerPlaying = false
    @State private var sequencerTask: Task<Void, Never>?
    @State private var currentStep = 0
    @State private var sequencerTracks = SequencerTrack.defaults
    @State private var selectedTrackID: UUID?

    private let noteNames = ["DO", "DO♯", "RE", "RE♯", "MI", "FA", "FA♯", "SOL", "SOL♯", "LA", "LA♯", "SI"]

    enum ScaleMode: String, CaseIterable, Identifiable {
        case chromatic, major, minor, pentatonic
        var id: String { rawValue }
        var intervals: [Int] {
            switch self {
            case .chromatic: return Array(0...11)
            case .major: return [0, 2, 4, 5, 7, 9, 11]
            case .minor: return [0, 2, 3, 5, 7, 8, 10]
            case .pentatonic: return [0, 2, 4, 7, 9]
            }
        }
    }

    var body: some View {
        VStack(spacing: 0) {
            header
            Divider()
            HStack(spacing: 0) {
                sidebar
                Divider()
                sequencerWorkspace
            }
        }
        .background(appBackground)
        .preferredColorScheme(isDarkTheme ? .dark : .light)
        .frame(minWidth: 1180, minHeight: 720)
        .fileImporter(
            isPresented: $showMIDIImporter,
            allowedContentTypes: [UTType(filenameExtension: "mid")!, UTType(filenameExtension: "midi")!],
            allowsMultipleSelection: true
        ) { result in
            importMIDI(result)
        }
        .onAppear {
            installComputerKeyboard()
            if selectedFileID == nil, let first = midiLibrary.files.first { selectedFileID = first.id }
            if let window = NSApp.keyWindow, !window.styleMask.contains(.fullScreen) {
                window.toggleFullScreen(nil)
            }
        }
        .onChange(of: selectedFileID) { _ in loadSelectedFile() }
        .alert("Eliminare il file MIDI?", isPresented: $showDeleteConfirmation) {
            Button("Elimina", role: .destructive) { deletePendingFile() }
            Button("Annulla", role: .cancel) { pendingDeleteID = nil }
        } message: {
            Text("Il file verrà rimosso dalla libreria dell’app.")
        }
        .onDisappear {
            stopSequencer()
            stopMIDIPlayback()
            if let keyDownMonitor { NSEvent.removeMonitor(keyDownMonitor) }
        }
    }

    private var appBackground: Color { isDarkTheme ? Color(red: 0.055, green: 0.065, blue: 0.085) : Color(red: 0.96, green: 0.965, blue: 0.98) }
    private var panelBackground: Color { isDarkTheme ? Color(red: 0.075, green: 0.085, blue: 0.11) : Color.white }
    private var elevatedBackground: Color { isDarkTheme ? Color(red: 0.11, green: 0.125, blue: 0.16) : Color(red: 0.91, green: 0.925, blue: 0.95) }
    private var primaryText: Color { isDarkTheme ? .white : Color(red: 0.1, green: 0.12, blue: 0.16) }

    private var header: some View {
        HStack(spacing: 16) {
            HStack(spacing: 9) {
                Image(systemName: "waveform.path.ecg")
                    .foregroundStyle(.purple)
                    .font(.title2.weight(.bold))
                VStack(alignment: .leading, spacing: 1) {
                    Text("SLOOP").font(.system(size: 15, weight: .black, design: .rounded)).tracking(1.8)
                    Text("MIDI STATION").font(.system(size: 9, weight: .bold, design: .monospaced)).foregroundStyle(.secondary)
                }
            }
            Divider().frame(height: 28)
            Button(action: toggleSequencer) {
                Label(isSequencerPlaying ? "Stop" : "Play", systemImage: isSequencerPlaying ? "stop.fill" : "play.fill")
            }
            .buttonStyle(.borderedProminent)
            .tint(isSequencerPlaying ? .orange : .purple)
            Button(action: stopSequencer) { Image(systemName: "arrow.counterclockwise") }
                .buttonStyle(.bordered)
                .help("Riporta al primo step")
            HStack(spacing: 7) {
                Text("BPM").font(.caption.weight(.bold)).foregroundStyle(.secondary)
                TextField("112", value: $tempo, format: .number)
                    .textFieldStyle(.roundedBorder)
                    .frame(width: 64)
                Text("4/4").font(.caption.monospaced()).foregroundStyle(.secondary)
            }
            .padding(.leading, 6)
            Spacer()
            Picker("MIDI", selection: $midi.selectedID) {
                Text("Nessuna porta").tag(Optional<MIDIEndpointRef>.none)
                ForEach(midi.destinations) { Text($0.name).tag(Optional($0.id)) }
            }
            .frame(width: 190)
            Button(action: { midi.refresh() }) { Image(systemName: "arrow.clockwise") }.help("Aggiorna porte MIDI")
            Button(action: { isDarkTheme.toggle() }) {
                Image(systemName: isDarkTheme ? "sun.max.fill" : "moon.fill")
            }
            .buttonStyle(.bordered)
            .help(isDarkTheme ? "Passa al tema chiaro" : "Passa al tema scuro")
            Button(action: { NSApp.keyWindow?.toggleFullScreen(nil) }) { Image(systemName: "arrow.up.left.and.arrow.down.right") }
                .buttonStyle(.bordered)
                .help("Schermo intero")
        }
        .padding(.horizontal, 22)
        .padding(.vertical, 12)
        .foregroundStyle(primaryText)
    }

    private var sidebar: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack {
                Label("TRACKS", systemImage: "square.stack.3d.up")
                    .font(.caption.weight(.bold)).foregroundStyle(.secondary)
                Spacer()
                Button(action: addTrack) { Image(systemName: "plus") }.buttonStyle(.plain)
            }
            VStack(spacing: 5) {
                ForEach(sequencerTracks) { track in
                    trackRow(track)
                }
            }
            Divider()
            HStack {
                Label("MIDI LIBRARY", systemImage: "music.note.list")
                    .font(.caption.weight(.bold)).foregroundStyle(.secondary)
                Spacer()
                Button("Importa") { showMIDIImporter = true }.font(.caption)
            }
            if midiLibrary.files.isEmpty {
                Text("Importa uno o più file MIDI per usarli come materiale di partenza.")
                    .font(.caption).foregroundStyle(.secondary)
            } else {
                ScrollView {
                    VStack(alignment: .leading, spacing: 6) {
                        ForEach(midiLibrary.files) { file in
                            Button(action: { selectedFileID = file.id }) {
                                HStack(spacing: 8) {
                                    Image(systemName: selectedFileID == file.id ? "checkmark.circle.fill" : "music.note")
                                        .foregroundStyle(selectedFileID == file.id ? .green : .secondary)
                                    Text(file.name).lineLimit(1)
                                    Spacer()
                                }
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }
                .frame(maxHeight: 150)
            }
            Spacer()
            VStack(alignment: .leading, spacing: 7) {
                Text("MIDI STATUS").font(.caption2.weight(.bold)).foregroundStyle(.secondary)
                HStack(spacing: 7) {
                    Circle().fill(midi.selectedID == nil ? .gray : .green).frame(width: 8, height: 8)
                    Text(midi.selectedID == nil ? "Offline" : "FM-1 online").font(.caption)
                }
                Text("NOTE CH \(Int(noteChannel))  •  FX CH \(Int(fxChannel))").font(.caption.monospaced()).foregroundStyle(.secondary)
            }
        }
        .padding(.horizontal, 22)
        .padding(.vertical, 18)
        .frame(width: 270, alignment: .topLeading)
        .frame(maxHeight: .infinity, alignment: .topLeading)
        .background(panelBackground)
    }

    private func trackRow(_ track: SequencerTrack) -> some View {
        let isSelected = selectedTrackID == track.id
        return HStack(spacing: 8) {
            Button(action: { selectedTrackID = track.id }) {
                HStack(spacing: 8) {
                RoundedRectangle(cornerRadius: 2).fill(track.color).frame(width: 4, height: 28)
                VStack(alignment: .leading, spacing: 2) {
                    Text(track.name).font(.callout.weight(.semibold))
                    Text("MIDI CH \(track.channel)").font(.caption2.monospaced()).foregroundStyle(.secondary)
                }
                Spacer()
                }
            }
            .buttonStyle(.plain)
            Button("M", action: { toggleMute(track.id) }).buttonStyle(.plain).font(.caption2.weight(.bold)).foregroundStyle(track.isMuted ? .orange : .secondary)
            Button("S", action: { toggleSolo(track.id) }).buttonStyle(.plain).font(.caption2.weight(.bold)).foregroundStyle(track.isSolo ? .green : .secondary)
        }
        .padding(.horizontal, 8).padding(.vertical, 7)
        .background(isSelected ? track.color.opacity(0.15) : .clear, in: RoundedRectangle(cornerRadius: 7))
        .foregroundStyle(primaryText)
    }

    private var sequencerWorkspace: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .bottom) {
                VStack(alignment: .leading, spacing: 4) {
                    Text("PATTERN 01").font(.system(size: 22, weight: .bold, design: .rounded)).foregroundStyle(primaryText)
                    Text("16 steps  •  1 bar  •  \(selectedTrackName)").font(.caption.monospaced()).foregroundStyle(.secondary)
                }
                Spacer()
                Picker("Length", selection: .constant(16)) {
                    Text("16").tag(16); Text("32").tag(32); Text("64").tag(64)
                }.pickerStyle(.segmented).frame(width: 150)
                Button("Importa") { showMIDIImporter = true }.buttonStyle(.bordered)
            }
            .padding(.leading, 26).padding(.trailing, 28).padding(.top, 22).padding(.bottom, 16)
            Divider()
            ScrollView([.vertical, .horizontal]) {
                VStack(alignment: .leading, spacing: 7) {
                    HStack(spacing: 7) {
                        Text("").frame(width: 155)
                        ForEach(0..<16, id: \.self) { step in
                            Text("\(step + 1)").font(.caption2.monospaced()).foregroundStyle(step == currentStep && isSequencerPlaying ? .purple : .secondary).frame(width: 48)
                        }
                    }
                    ForEach(sequencerTracks) { track in
                        sequencerRow(track)
                    }
                }
                .padding(24)
            }
            Divider()
            VStack(alignment: .leading, spacing: 12) {
                HStack {
                    Text("PERFORMANCE").font(.caption.weight(.bold)).foregroundStyle(.secondary)
                    Spacer()
                    Button("Tutte note off") { midi.send([0xB0 | channelByte, 123, 0]); activeNotes.removeAll() }.buttonStyle(.bordered)
                    Picker("Note", selection: $noteChannel) {
                        ForEach(1...16, id: \.self) { Text("N \($0)").tag(Double($0)) }
                    }
                    .frame(width: 76)
                    Picker("FX", selection: $fxChannel) {
                        ForEach(1...16, id: \.self) { Text("FX \($0)").tag(Double($0)) }
                    }
                    .frame(width: 78)
                    Toggle("Accordi", isOn: $chordMode).toggleStyle(.switch)
                    Toggle("Sustain", isOn: $sustain).toggleStyle(.switch)
                }
                HStack(spacing: 12) {
                    Button("−") { keyboardBase = max(0, keyboardBase - 12) }
                    Text("\(noteNames[keyboardBase % 12])\(keyboardBase / 12 - 1)").font(.caption.monospaced())
                    Button("+") { keyboardBase = min(96, keyboardBase + 12) }
                    Slider(value: $velocity, in: 1...127, step: 1).frame(width: 170)
                    Text("VEL \(Int(velocity))").font(.caption.monospaced()).foregroundStyle(.secondary)
                    Spacer()
                    Text("A W S E D F T G Y H U J K")
                        .font(.caption2.monospaced())
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                        .minimumScaleFactor(0.75)
                }
            }
            .padding(.horizontal, 24)
            .padding(.vertical, 18)
            .background(panelBackground)
            effectsPanel
        }
        .background(appBackground)
    }

    private var selectedTrackName: String { sequencerTracks.first(where: { $0.id == selectedTrackID })?.name ?? "Track 1" }

    private func sequencerRow(_ track: SequencerTrack) -> some View {
        HStack(spacing: 7) {
            HStack(spacing: 7) {
                RoundedRectangle(cornerRadius: 2).fill(track.color).frame(width: 4, height: 38)
                Text(track.name).font(.callout.weight(.semibold)).foregroundStyle(primaryText).lineLimit(1)
            }.frame(width: 155, alignment: .leading)
            ForEach(0..<16, id: \.self) { step in
                let active = track.steps[step].note != nil
                Button(action: { toggleStep(trackID: track.id, step: step) }) {
                    VStack(spacing: 3) {
                        Text(active ? noteNames[(track.steps[step].note ?? 0) % 12] : "—")
                            .font(.caption2.weight(.bold)).foregroundStyle(active ? .white : .secondary)
                        Text(active ? "\(track.steps[step].velocity)" : "")
                            .font(.system(size: 8, design: .monospaced)).foregroundStyle(.white.opacity(0.7))
                    }
                    .frame(width: 48, height: 38)
                    .background(active ? track.color : elevatedBackground, in: RoundedRectangle(cornerRadius: 6))
                    .overlay(RoundedRectangle(cornerRadius: 6).stroke(step == currentStep && isSequencerPlaying ? .white : .clear, lineWidth: 2))
                }
                .buttonStyle(.plain)
            }
        }
    }

    private func addTrack() {
        guard sequencerTracks.count < 8 else { return }
        let colors: [Color] = [.purple, .blue, .green, .orange, .pink, .cyan, .yellow, .red]
        let track = SequencerTrack(name: "Track \(sequencerTracks.count + 1)", channel: sequencerTracks.count + 1, color: colors[sequencerTracks.count % colors.count])
        sequencerTracks.append(track)
        selectedTrackID = track.id
    }

    private func toggleMute(_ id: UUID) {
        guard let index = sequencerTracks.firstIndex(where: { $0.id == id }) else { return }
        sequencerTracks[index].isMuted.toggle()
    }

    private func toggleSolo(_ id: UUID) {
        guard let index = sequencerTracks.firstIndex(where: { $0.id == id }) else { return }
        sequencerTracks[index].isSolo.toggle()
    }

    private func toggleStep(trackID: UUID, step: Int) {
        guard let index = sequencerTracks.firstIndex(where: { $0.id == trackID }) else { return }
        if sequencerTracks[index].steps[step].note == nil {
            sequencerTracks[index].steps[step].note = min(127, max(0, quantizedNote(keyboardBase)))
            sequencerTracks[index].steps[step].velocity = Int(velocity)
        } else {
            sequencerTracks[index].steps[step].note = nil
        }
    }

    private func toggleSequencer() {
        if isSequencerPlaying { stopSequencer(); return }
        isSequencerPlaying = true
        midi.send([0xFA]) // Start: FM-1 riparte dallo step 0.
        sequencerTask = Task { @MainActor in
            while !Task.isCancelled {
                let clockInterval = 60.0 / max(30.0, tempo) / 24.0
                let soloActive = sequencerTracks.contains(where: { $0.isSolo })
                currentStep = (currentStep + 1) % 16
                for clock in 0..<6 {
                    midi.send([0xF8]) // MIDI Clock: 24 tick per quarter note.
                    if clock == 0 {
                        for track in sequencerTracks where !track.isMuted && (!soloActive || track.isSolo) {
                            guard let note = track.steps[currentStep].note else { continue }
                            midi.send([0x90 | UInt8(max(0, min(15, track.channel - 1))), UInt8(note), UInt8(track.steps[currentStep].velocity)])
                        }
                    }
                    if clock == 4 {
                        for track in sequencerTracks where !track.isMuted && (!soloActive || track.isSolo) {
                            guard let note = track.steps[currentStep].note else { continue }
                            midi.send([0x80 | UInt8(max(0, min(15, track.channel - 1))), UInt8(note), 0])
                        }
                    }
                    try? await Task.sleep(for: .seconds(clockInterval))
                }
            }
        }
    }

    private func stopSequencer() {
        sequencerTask?.cancel()
        sequencerTask = nil
        isSequencerPlaying = false
        currentStep = 0
        midi.send([0xFC]) // Stop.
        midi.send([0xB0 | channelByte, 123, 0])
    }

    private var channelByte: UInt8 { UInt8(max(0, min(15, Int(noteChannel) - 1))) }
    private var fxChannelByte: UInt8 { UInt8(max(0, min(15, Int(fxChannel) - 1))) }

    private var effectsPanel: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("FM-1 FX").font(.caption.weight(.bold)).foregroundStyle(.secondary)
                Text("CC 0–23").font(.caption2.monospaced()).foregroundStyle(.secondary)
                Spacer()
                Text("FX channel \(Int(fxChannel))").font(.caption2.monospaced()).foregroundStyle(.secondary)
            }
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 10) {
                    ForEach(FM1EffectParameter.allCases) { parameter in
                        fxControl(parameter)
                    }
                }
            }
        }
        .padding(.horizontal, 24)
        .padding(.vertical, 12)
        .background(panelBackground)
    }

    @ViewBuilder
    private func fxControl(_ parameter: FM1EffectParameter) -> some View {
        let value = Binding<Double>(
            get: { fxValues[parameter.cc] ?? 0 },
            set: { newValue in
                fxValues[parameter.cc] = newValue
                sendFXCC(parameter.cc, value: newValue)
            }
        )
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 5) {
                Text(parameter.title).font(.caption.weight(.semibold)).lineLimit(1)
                Text("CC \(parameter.cc)").font(.system(size: 9, design: .monospaced)).foregroundStyle(.secondary)
            }
            if parameter.isSwitch {
                Toggle("", isOn: Binding(
                    get: { (fxValues[parameter.cc] ?? 0) > 0 },
                    set: { enabled in
                        let newValue = enabled ? 1.0 : 0.0
                        fxValues[parameter.cc] = newValue
                        sendFXCC(parameter.cc, value: newValue)
                    }
                ))
                .labelsHidden()
                .toggleStyle(.switch)
            } else {
                Slider(value: value, in: 0...parameter.maximum, step: 1)
                Text("\(Int(fxValues[parameter.cc] ?? 0)) / \(Int(parameter.maximum))")
                    .font(.system(size: 9, design: .monospaced)).foregroundStyle(.secondary)
            }
        }
        .padding(10)
        .frame(width: parameter.isSwitch ? 92 : 142, height: 66, alignment: .topLeading)
        .background(elevatedBackground, in: RoundedRectangle(cornerRadius: 7))
    }

    private func sendFXCC(_ cc: Int, value: Double) {
        midi.send([0xB0 | fxChannelByte, UInt8(cc), UInt8(max(0, min(127, Int(value.rounded()))))])
    }

    private func quantizedNote(_ note: Int) -> Int {
        guard scale != .chromatic else { return note }
        let octave = note / 12
        let pitch = (note % 12 - root + 12) % 12
        let nearest = scale.intervals.min { abs($0 - pitch) < abs($1 - pitch) } ?? 0
        return octave * 12 + ((root + nearest) % 12)
    }

    private func play(note: Int, autoRelease: Bool = true) {
        let notes = (chordMode ? [note, note + 4, note + 7] : [note]).map { min(127, max(0, $0)) }
        for current in notes {
            activeNotes.insert(current)
            midi.send([0x90 | channelByte, UInt8(current), UInt8(velocity)])
        }
        guard autoRelease, !sustain else { return }
        Task { @MainActor in
            try? await Task.sleep(for: .milliseconds(280))
            for current in notes {
                activeNotes.remove(current)
                midi.send([0x80 | channelByte, UInt8(current), 0])
            }
        }
    }

    private func playArpeggio() {
        let base = quantizedNote(keyboardBase)
        let notes = [base, base + 4, base + 7, base + 12]
        Task { @MainActor in
            for note in notes {
                midi.send([0x90 | channelByte, UInt8(note), UInt8(velocity)])
                try? await Task.sleep(for: .milliseconds(180))
                midi.send([0x80 | channelByte, UInt8(note), 0])
            }
        }
    }

    private func release(note: Int) {
        guard !sustain else { return }
        activeNotes.remove(note)
        midi.send([0x80 | channelByte, UInt8(note), 0])
    }

    private func importMIDI(_ result: Result<[URL], Error>) {
        do {
            let imported = try midiLibrary.importFiles(try result.get())
            if let first = imported.first { selectedFileID = first.id }
            if !midiLibrary.lastImportFailures.isEmpty {
                midi.errorMessage = "Importati \(imported.count) file; alcuni file non sono validi."
            }
        } catch {
            midi.errorMessage = "Import MIDI fallito: \(error.localizedDescription)"
        }
    }

    private func loadSelectedFile() {
        guard let selectedFileID,
              let file = midiLibrary.files.first(where: { $0.id == selectedFileID }) else {
            midiSequence = nil
            return
        }
        do {
            midiSequence = try midiLibrary.load(file)
        } catch {
            midiSequence = nil
            midi.errorMessage = "Lettura MIDI fallita: \(error.localizedDescription)"
        }
    }

    private func rename(_ file: StoredMIDIFile) {
        let alert = NSAlert()
        alert.messageText = "Rinomina MIDI"
        alert.informativeText = "Scegli un nome per il file nella libreria."
        let field = NSTextField(string: file.name)
        field.frame = NSRect(x: 0, y: 0, width: 300, height: 24)
        alert.accessoryView = field
        alert.addButton(withTitle: "Rinomina")
        alert.addButton(withTitle: "Annulla")
        guard alert.runModal() == .alertFirstButtonReturn else { return }
        do {
            try midiLibrary.rename(file, to: field.stringValue)
        } catch {
            midi.errorMessage = error.localizedDescription
        }
    }

    private func deletePendingFile() {
        guard let pendingDeleteID,
              let file = midiLibrary.files.first(where: { $0.id == pendingDeleteID }) else { return }
        do {
            if selectedFileID == file.id {
                stopMIDIPlayback()
                midiSequence = nil
                selectedFileID = nil
            }
            try midiLibrary.delete(file)
            if selectedFileID == nil, let first = midiLibrary.files.first { selectedFileID = first.id }
        } catch {
            midi.errorMessage = "Eliminazione MIDI fallita: \(error.localizedDescription)"
        }
        self.pendingDeleteID = nil
    }

    private func playMIDI() {
        guard let sequence = midiSequence, !isPlayingMIDI else { return }
        isPlayingMIDI = true
        midiPlaybackTask = Task { @MainActor in
            var previousTick = 0
            var tempo = 500_000
            for item in sequence.items {
                if Task.isCancelled { break }
                let deltaTicks = max(0, item.tick - previousTick)
                let seconds = Double(deltaTicks) * Double(tempo) / (Double(sequence.ticksPerBeat) * 1_000_000.0)
                if seconds > 0 {
                    try? await Task.sleep(for: .seconds(seconds))
                }
                if Task.isCancelled { break }
                if let newTempo = item.tempo { tempo = newTempo }
                if let bytes = item.bytes {
                    midi.send(bytes)
                    if bytes.count >= 3, (bytes[0] & 0xF0) == 0x90 {
                        let note = Int(bytes[1])
                        if bytes[2] > 0 { activeNotes.insert(note) } else { activeNotes.remove(note) }
                    } else if bytes.count >= 2, (bytes[0] & 0xF0) == 0x80 {
                        activeNotes.remove(Int(bytes[1]))
                    }
                }
                previousTick = item.tick
            }
            activeNotes.removeAll()
            isPlayingMIDI = false
        }
    }

    private func stopMIDIPlayback() {
        midiPlaybackTask?.cancel()
        midiPlaybackTask = nil
        isPlayingMIDI = false
        midi.send([0xB0 | channelByte, 123, 0])
        activeNotes.removeAll()
    }

    private func installComputerKeyboard() {
        let mapping: [String: Int] = [
            "a": 0, "w": 1, "s": 2, "e": 3, "d": 4, "f": 5,
            "t": 6, "g": 7, "y": 8, "h": 9, "u": 10, "j": 11, "k": 12
        ]
        keyDownMonitor = NSEvent.addLocalMonitorForEvents(matching: [.keyDown, .keyUp]) { event in
            guard NSApp.isActive,
                  let key = event.charactersIgnoringModifiers?.lowercased(),
                  let offset = mapping[key], !event.isARepeat else { return event }
            let note = min(127, max(0, keyboardBase + offset))
            if event.type == .keyDown { play(note: note, autoRelease: false) } else { release(note: note) }
            return nil
        }
    }
}

enum FM1EffectParameter: Int, CaseIterable, Identifiable {
    case filterSwitch = 0, filterType, filterCutoff, filterQ
    case reverbSwitch, reverbType, reverbDecay, reverbMix
    case delaySwitch, delayDecay, delayRate, delayMix
    case distortionSwitch, distortionGain, distortionTone, distortionLevel
    case chorusSwitch, chorusFreq, chorusDepth, chorusMix
    case phaserSwitch, phaserFreq, phaserDepth, phaserMix

    var id: Int { rawValue }
    var cc: Int { rawValue }
    var title: String {
        switch self {
        case .filterSwitch: return "Filter"
        case .filterType: return "Filter type"
        case .filterCutoff: return "Cutoff"
        case .filterQ: return "Filter Q"
        case .reverbSwitch: return "Reverb"
        case .reverbType: return "Reverb type"
        case .reverbDecay: return "Reverb decay"
        case .reverbMix: return "Reverb mix"
        case .delaySwitch: return "Delay"
        case .delayDecay: return "Delay decay"
        case .delayRate: return "Delay rate"
        case .delayMix: return "Delay mix"
        case .distortionSwitch: return "Distortion"
        case .distortionGain: return "Dist gain"
        case .distortionTone: return "Dist tone"
        case .distortionLevel: return "Dist level"
        case .chorusSwitch: return "Chorus"
        case .chorusFreq: return "Chorus freq"
        case .chorusDepth: return "Chorus depth"
        case .chorusMix: return "Chorus mix"
        case .phaserSwitch: return "Phaser"
        case .phaserFreq: return "Phaser freq"
        case .phaserDepth: return "Phaser depth"
        case .phaserMix: return "Phaser mix"
        }
    }
    var isSwitch: Bool { [0, 4, 8, 12, 16, 20].contains(cc) }
    var maximum: Double {
        switch self {
        case .filterType, .reverbType: return 2
        case .filterQ: return 10
        case .filterCutoff: return 107
        default: return 100
        }
    }
}

struct SequencerStep {
    var note: Int?
    var velocity: Int = 100
    var gate: Double = 0.8
}

struct SequencerTrack: Identifiable {
    let id: UUID
    var name: String
    var channel: Int
    var color: Color
    var isMuted = false
    var isSolo = false
    var steps: [SequencerStep]

    init(id: UUID = UUID(), name: String, channel: Int, color: Color, steps: [SequencerStep] = Array(repeating: SequencerStep(note: nil), count: 16)) {
        self.id = id
        self.name = name
        self.channel = channel
        self.color = color
        self.steps = steps
    }

    static var defaults: [SequencerTrack] {
        [
            SequencerTrack(name: "FM Bass", channel: 1, color: .purple),
            SequencerTrack(name: "FM Keys", channel: 2, color: .blue),
            SequencerTrack(name: "Percussion", channel: 10, color: .orange),
            SequencerTrack(name: "Lead", channel: 3, color: .green)
        ]
    }
}

struct StoredMIDIFile: Identifiable, Codable, Hashable {
    let id: UUID
    var name: String
    let filename: String
    let importedAt: Date
}

@MainActor
final class MIDILibrary: ObservableObject {
    @Published private(set) var files: [StoredMIDIFile] = []
    private(set) var lastImportFailures: [String] = []

    private let fileManager = FileManager.default
    private let directoryURL: URL
    private let indexURL: URL

    init() {
        let applicationSupport = fileManager.urls(for: .applicationSupportDirectory, in: .userDomainMask).first!
        directoryURL = applicationSupport.appendingPathComponent("FM1MidiController/MIDI Library", isDirectory: true)
        indexURL = directoryURL.appendingPathComponent("library.json")
        try? fileManager.createDirectory(at: directoryURL, withIntermediateDirectories: true)
        loadIndex()
    }

    func importFiles(_ urls: [URL]) throws -> [StoredMIDIFile] {
        var imported: [StoredMIDIFile] = []
        var failures: [String] = []
        lastImportFailures = []

        for url in urls {
            let accessed = url.startAccessingSecurityScopedResource()
            defer { if accessed { url.stopAccessingSecurityScopedResource() } }
            let id = UUID()
            let storedURL = directoryURL.appendingPathComponent("\(id.uuidString).mid")
            do {
                try fileManager.copyItem(at: url, to: storedURL)
                _ = try MIDIFileParser.parse(url: storedURL)
                let file = StoredMIDIFile(
                    id: id,
                    name: url.deletingPathExtension().lastPathComponent,
                    filename: storedURL.lastPathComponent,
                    importedAt: Date()
                )
                files.append(file)
                imported.append(file)
            } catch {
                try? fileManager.removeItem(at: storedURL)
                failures.append("\(url.lastPathComponent): \(error.localizedDescription)")
            }
        }

        try saveIndex()
        lastImportFailures = failures
        if imported.isEmpty, let firstFailure = failures.first { throw LibraryError.importFailed(firstFailure) }
        return imported
    }

    func load(_ file: StoredMIDIFile) throws -> MIDISequence {
        try MIDIFileParser.parse(url: directoryURL.appendingPathComponent(file.filename))
    }

    func rename(_ file: StoredMIDIFile, to requestedName: String) throws {
        let name = requestedName.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !name.isEmpty else { throw LibraryError.emptyName }
        guard let index = files.firstIndex(where: { $0.id == file.id }) else { return }
        files[index].name = name
        try saveIndex()
    }

    func delete(_ file: StoredMIDIFile) throws {
        try fileManager.removeItem(at: directoryURL.appendingPathComponent(file.filename))
        files.removeAll { $0.id == file.id }
        try saveIndex()
    }

    private func loadIndex() {
        guard let data = try? Data(contentsOf: indexURL),
              let decoded = try? JSONDecoder().decode([StoredMIDIFile].self, from: data) else { return }
        files = decoded.filter { fileManager.fileExists(atPath: directoryURL.appendingPathComponent($0.filename).path) }
    }

    private func saveIndex() throws {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
        try encoder.encode(files).write(to: indexURL, options: .atomic)
    }

    enum LibraryError: LocalizedError {
        case emptyName
        case importFailed(String)

        var errorDescription: String? {
            switch self {
            case .emptyName: return "Il nome del file non può essere vuoto."
            case .importFailed(let detail): return "Nessun file MIDI importato: \(detail)"
            }
        }
    }
}

struct MIDISequence {
    let name: String
    let ticksPerBeat: Int
    let items: [MIDISequenceItem]
}

struct MIDISequenceItem {
    let tick: Int
    let bytes: [UInt8]?
    let tempo: Int?
}

enum MIDIFileParser {
    enum ParseError: LocalizedError {
        case invalidFile
        case unsupportedDivision
        case truncated

        var errorDescription: String? {
            switch self {
            case .invalidFile: return "Il file non è un MIDI Standard valido."
            case .unsupportedDivision: return "Il file usa una divisione MIDI non supportata."
            case .truncated: return "Il file MIDI è incompleto o danneggiato."
            }
        }
    }

    static func parse(url: URL) throws -> MIDISequence {
        let data = try Data(contentsOf: url)
        var offset = 0
        guard readString(data, &offset, count: 4) == "MThd" else { throw ParseError.invalidFile }
        guard try readUInt32(data, &offset) == 6 else { throw ParseError.invalidFile }
        _ = try readUInt16(data, &offset) // format
        let trackCount = try readUInt16(data, &offset)
        let division = try readUInt16(data, &offset)
        guard division & 0x8000 == 0 else { throw ParseError.unsupportedDivision }

        var items: [MIDISequenceItem] = []
        for _ in 0..<trackCount {
            guard readString(data, &offset, count: 4) == "MTrk" else { throw ParseError.invalidFile }
            let trackLength = try readUInt32(data, &offset)
            guard offset + trackLength <= data.count else { throw ParseError.truncated }
            let trackEnd = offset + trackLength
            var tick = 0
            var runningStatus: UInt8?

            while offset < trackEnd {
                tick += try readVariableLength(data, &offset)
                guard offset < trackEnd else { throw ParseError.truncated }
                let first = data[offset]
                var status: UInt8
                var firstData: UInt8?
                if first & 0x80 != 0 {
                    status = first
                    offset += 1
                    if status < 0xF0 { runningStatus = status }
                } else {
                    guard let runningStatus else { throw ParseError.invalidFile }
                    status = runningStatus
                    firstData = first
                    offset += 1
                }

                if status == 0xFF {
                    guard offset < trackEnd else { throw ParseError.truncated }
                    let metaType = data[offset]
                    offset += 1
                    let length = try readVariableLength(data, &offset)
                    guard offset + length <= trackEnd else { throw ParseError.truncated }
                    if metaType == 0x51, length == 3 {
                        let tempo = Int(data[offset]) << 16 | Int(data[offset + 1]) << 8 | Int(data[offset + 2])
                        items.append(MIDISequenceItem(tick: tick, bytes: nil, tempo: tempo))
                    }
                    offset += length
                    if metaType == 0x2F { break }
                    continue
                }

                if status == 0xF0 || status == 0xF7 {
                    let length = try readVariableLength(data, &offset)
                    guard offset + length <= trackEnd else { throw ParseError.truncated }
                    offset += length
                    continue
                }

                let command = status & 0xF0
                let dataLength = (command == 0xC0 || command == 0xD0) ? 1 : 2
                var message = [status]
                if let firstData { message.append(firstData) }
                while message.count < dataLength + 1 {
                    guard offset < trackEnd else { throw ParseError.truncated }
                    message.append(data[offset])
                    offset += 1
                }
                items.append(MIDISequenceItem(tick: tick, bytes: message, tempo: nil))
            }
            offset = trackEnd
        }

        let sorted = items.enumerated().sorted {
            $0.element.tick == $1.element.tick ? $0.offset < $1.offset : $0.element.tick < $1.element.tick
        }.map(\.element)
        return MIDISequence(name: url.deletingPathExtension().lastPathComponent, ticksPerBeat: Int(division), items: sorted)
    }

    private static func readString(_ data: Data, _ offset: inout Int, count: Int) -> String? {
        guard offset + count <= data.count else { return nil }
        let value = String(bytes: data[offset..<(offset + count)], encoding: .ascii)
        offset += count
        return value
    }

    private static func readUInt16(_ data: Data, _ offset: inout Int) throws -> Int {
        guard offset + 2 <= data.count else { throw ParseError.truncated }
        let value = Int(data[offset]) << 8 | Int(data[offset + 1])
        offset += 2
        return value
    }

    private static func readUInt32(_ data: Data, _ offset: inout Int) throws -> Int {
        guard offset + 4 <= data.count else { throw ParseError.truncated }
        let value = Int(data[offset]) << 24 | Int(data[offset + 1]) << 16 | Int(data[offset + 2]) << 8 | Int(data[offset + 3])
        offset += 4
        return value
    }

    private static func readVariableLength(_ data: Data, _ offset: inout Int) throws -> Int {
        var value = 0
        for _ in 0..<4 {
            guard offset < data.count else { throw ParseError.truncated }
            let byte = data[offset]
            offset += 1
            value = (value << 7) | Int(byte & 0x7F)
            if byte & 0x80 == 0 { return value }
        }
        throw ParseError.invalidFile
    }
}

struct StatusPill: View {
    let title: String
    let value: String
    let color: Color

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(title).font(.caption2.weight(.bold)).foregroundStyle(.secondary)
            Text(value).font(.caption.weight(.bold)).foregroundStyle(color)
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 7)
        .background(.white.opacity(0.06), in: Capsule())
    }
}

struct PianoKeyboardView: View {
    let baseNote: Int
    let noteNames: [String]
    let activeNotes: Set<Int>
    let onDown: (Int) -> Void
    let onUp: (Int) -> Void

    var body: some View {
        GeometryReader { proxy in
            let notes = Array(baseNote...min(127, baseNote + 24))
            let blackPitchClasses: Set<Int> = [1, 3, 6, 8, 10]
            let whiteNotes = notes.filter { !blackPitchClasses.contains($0 % 12) }
            let blackNotes = notes.filter { blackPitchClasses.contains($0 % 12) }
            let whiteWidth = proxy.size.width / CGFloat(max(1, whiteNotes.count))
            let blackWidth = whiteWidth * 0.58
            let blackHeight = proxy.size.height * 0.62

            ZStack(alignment: .topLeading) {
                ForEach(Array(whiteNotes.enumerated()), id: \.element) { index, note in
                    PianoKey(
                        label: noteNames[note % 12],
                        isBlack: false,
                        isActive: activeNotes.contains(note),
                        onDown: { onDown(note) },
                        onUp: { onUp(note) }
                    )
                    .frame(width: max(1, whiteWidth - 3), height: proxy.size.height)
                    .position(
                        x: whiteWidth * (CGFloat(index) + 0.5),
                        y: proxy.size.height / 2
                    )
                }

                ForEach(blackNotes, id: \.self) { note in
                    let leftWhiteCount = whiteNotes.filter { $0 < note }.count
                    PianoKey(
                        label: noteNames[note % 12],
                        isBlack: true,
                        isActive: activeNotes.contains(note),
                        onDown: { onDown(note) },
                        onUp: { onUp(note) }
                    )
                    .frame(width: max(1, blackWidth), height: blackHeight)
                    .position(
                        x: whiteWidth * CGFloat(leftWhiteCount),
                        y: blackHeight / 2
                    )
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
    }
}

struct PianoKey: View {
    let label: String
    let isBlack: Bool
    let isActive: Bool
    let onDown: () -> Void
    let onUp: () -> Void
    @State private var pressed = false

    var body: some View {
        RoundedRectangle(cornerRadius: 8)
            .fill(isActive || pressed ? Color.cyan : (isBlack ? Color(red: 0.08, green: 0.1, blue: 0.14) : Color(red: 0.82, green: 0.86, blue: 0.9)))
            .overlay {
                RoundedRectangle(cornerRadius: 8)
                    .stroke(isActive || pressed ? Color.white : Color.white.opacity(0.18), lineWidth: isActive || pressed ? 3 : 1)
            }
            .overlay(alignment: .bottom) {
                Text(label)
                    .font(.system(size: isBlack ? 10 : 13, weight: .bold, design: .rounded))
                    .foregroundStyle(isActive || pressed ? .white : (isBlack ? .white.opacity(0.75) : .black.opacity(0.65)))
                    .padding(.bottom, isBlack ? 9 : 18)
            }
            .shadow(color: isActive || pressed ? .cyan.opacity(0.8) : .black.opacity(0.25), radius: isActive || pressed ? 16 : 4)
            .contentShape(Rectangle())
            .gesture(
                DragGesture(minimumDistance: 0)
                    .onChanged { _ in
                        if !pressed {
                            pressed = true
                            onDown()
                        }
                    }
                    .onEnded { _ in
                        pressed = false
                        onUp()
                    }
            )
    }
}
