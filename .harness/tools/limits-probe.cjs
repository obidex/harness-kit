// limits-probe — preloaded into every Node process and worker of one command (limits.mjs run, K137) to note the
// most of its V8 heap each one used. It reads the process's own heap limit, so no one has to say what it is.
// It never changes what the command does: any fault of its own is swallowed.
'use strict';
try {
  const dir = process.env.HARNESS_LIMITS_DIR;
  if (dir) {
    const v8 = require('node:v8');
    const fs = require('node:fs');
    const { threadId } = require('node:worker_threads');
    const file = require('node:path').join(dir, `${process.pid}-${threadId}.json`);
    const gc = v8.GCProfiler ? new v8.GCProfiler() : null; // records the heap before every collection, natively
    if (gc) gc.start();
    let peak = 0, written = 0;
    const see = (n) => { if (n > peak) peak = n; };
    const write = () => {
      const h = v8.getHeapStatistics();
      see(h.used_heap_size);
      if (peak <= written) return;
      fs.writeFileSync(file, JSON.stringify({ used: peak, limit: h.heap_size_limit }));
      written = peak;
    };
    // a worker that is killed never says goodbye: keep what was seen while it ran
    setInterval(() => { try { const n = v8.getHeapStatistics().used_heap_size; if (n > written * 1.02) write(); } catch {} }, 500).unref();
    process.on('exit', () => {
      try {
        if (gc) for (const s of gc.stop()?.statistics || []) see(s.beforeGC.heapStatistics.usedHeapSize);
        write();
      } catch {}
    });
  }
} catch {}
