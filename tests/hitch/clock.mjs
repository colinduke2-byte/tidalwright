// performance.now() as this thread's own processor time, to the microsecond (clk.c: CLOCK_THREAD_CPUTIME_ID; node's own
// process.threadCpuUsage moves in steps of a few ms here, too coarse for 2 to 4 ms slices). Without a C compiler it falls back to it.
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
export const wallNow = performance.now.bind(performance);
export let fine = false;
try {
  const out = `${tmpdir()}/tw-clk-${process.arch}.node`;
  if (!existsSync(out)) execFileSync('gcc', ['-shared', '-fPIC', '-O2', '-o', out, new URL('./clk.c', import.meta.url).pathname]);
  const now = createRequire(import.meta.url)(out); performance.now = () => now(); fine = true;
} catch { await import('../cputime.mjs'); }
