import SwiftUI

@main
struct JayPApp: App {
    var body: some Scene {
        WindowGroup {
            WebContainer()
                .background(Color.black.ignoresSafeArea())
                .preferredColorScheme(.dark)
        }
    }
}
