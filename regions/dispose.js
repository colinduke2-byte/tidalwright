// Tidewright: the dispose queue (Phase 11, task 2.1; docs/PHASE11.md section 2, "Leave"). What a region leaves behind (its
// terrain tiles, its islands, its systems) is taken off the screen at once and freed here a little at a time, so leaving a
// region never costs one long frame.
//
//   const q = createDisposeQueue();
//   q.push(fn | [fn, ...], label)   steps to run later; one step is one piece of work (a tile root's subtree, one island's
//                                   dispose()); a step that throws is logged and dropped
//   q.run(ms)                       run steps until ms have passed (at least one step when any wait); returns how many ran
//   q.pending, q.stats              { queued, done, failed, maxStepMs, lastMs }
// The region loader runs it inside its own slice of the frame-build ledger (lod.js frameBudget, 1 ms).
export function createDisposeQueue({ now = () => performance.now() } = {}) {
  const steps = [];
  const stats = { queued: 0, done: 0, failed: 0, maxStepMs: 0, lastMs: 0 };
  const q = {
    stats,
    get pending() { return steps.length; },
    push(fn, label = '') {
      for (const f of Array.isArray(fn) ? fn : [fn]) if (typeof f === 'function') { steps.push([f, label]); stats.queued++; }
      return q;
    },
    run(ms = 1) {
      const t0 = now(); let n = 0;
      while (steps.length && (n === 0 || now() - t0 < ms)) {
        const [f, label] = steps.shift(), s0 = now();
        try { f(); stats.done++; } catch (e) { stats.failed++; console.warn(`Freeing ${label || 'a region part'} failed (${e.message})`); }
        const d = now() - s0; if (d > stats.maxStepMs) stats.maxStepMs = d;
        n++;
      }
      stats.lastMs = now() - t0;
      return n;
    },
    /** Run everything now (tests, or a page being closed). */
    flush() { let n = 0; while (steps.length) n += q.run(Infinity); return n; },
  };
  return q;
}

/** Steps that free an Object3D tree's own geometries (and InstancedMesh buffers), one mesh per step after it is taken off
 *  its parent. Materials and textures are shared kits (shore.js mats, makeToonMaterial keys) and stay. `keep(geometry)`
 *  may spare shared geometries (shore.js LIB). */
export function treeSteps(root, keep = () => false) {
  if (!root) return [];
  const list = [];
  root.traverse((o) => { if (o.geometry || o.isInstancedMesh) list.push(o); });
  const out = [() => { if (root.parent) root.parent.remove(root); }];
  for (const o of list) out.push(() => { if (o.geometry && !keep(o.geometry)) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); });
  return out;
}
