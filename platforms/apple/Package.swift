// swift-tools-version:5.9
import PackageDescription

let package = Package(
    name: "AipetrosSoundCore",
    products: [
        .library(name: "AipetrosSoundCore", targets: ["AipetrosSoundCore"])
    ],
    targets: [
        .target(name: "AipetrosSoundCore"),
        .testTarget(name: "AipetrosSoundCoreTests", dependencies: ["AipetrosSoundCore"]),
    ]
)
