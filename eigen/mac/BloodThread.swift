import Foundation

final class BloodThread: SerialExecutor, @unchecked Sendable {
    static let shared = BloodThread()
    private let ready = NSCondition()
    private var jobs = [UnownedJob]()

    private init() {
        let thread = Thread { self.run() }
        thread.name = "Eigen renderer"
        thread.qualityOfService = .userInitiated
        thread.start()
    }

    func enqueue(_ job: consuming ExecutorJob) {
        ready.lock()
        jobs.append(UnownedJob(job))
        ready.signal()
        ready.unlock()
    }

    private func run() {
        while true {
            ready.lock()
            while jobs.isEmpty { ready.wait() }
            let job = jobs.removeFirst()
            ready.unlock()
            autoreleasepool { job.runSynchronously(on: asUnownedSerialExecutor()) }
        }
    }
}
