// For the step-time checks: imported for its effect, it makes performance.now() count this thread's own processor time (ms) in place of the
// wall clock. A step's limit is a limit on its work; on a shared machine the wall clock also counts the waiting while other processes hold
// the cores, which failed the limits with the code unchanged. The limits themselves are as they were. The game's frame ledger reads the same
// clock, so it slices by the same measure. Not for a test that waits for a timer with a performance.now() deadline.
if (process.threadCpuUsage) performance.now = () => { const u = process.threadCpuUsage(); return (u.user + u.system) / 1000; };
