// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "FM1MidiStation",
    platforms: [.macOS(.v13)],
    products: [
        .executable(name: "FM1MidiStation", targets: ["FM1MidiController"])
    ],
    targets: [
        .executableTarget(name: "FM1MidiController")
    ]
)
