// A small pool of tile workers. Jobs wait in one queue; the most urgent (lowest priority number)
// goes to the next free worker.
export class WorkerPool {
  constructor(seed, count = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 4) - 1))) {
    this.queue = [];
    this.waiting = new Map();
    this.next = 1;
    this.workers = [];
    this.ready = Promise.all(Array.from({ length: count }, () => new Promise((resolve) => {
      const w = new Worker(new URL('./tileWorker.js', import.meta.url), { type: 'module' });
      w.busy = 0;
      w.onmessage = ({ data }) => {
        if (data.type === 'ready') { if (data.plan) this.waterPlan = data.plan; resolve(); this.pump(); return; }
        w.busy--;
        const job = this.waiting.get(data.id);
        this.waiting.delete(data.id);
        if (job) job.resolve(data);
        this.pump();
      };
      w.onerror = (e) => console.error('tile worker:', e.message || e);
      w.postMessage({ type: 'init', seed, wantPlan: this.workers.length === 0 });   // the page's island gets the first's plan of the water
      this.workers.push(w);
    })));
  }

  /** msg: { type, ... }; priority: smaller runs sooner. Returns a promise of the worker's answer. */
  run(msg, priority = 0) {
    return new Promise((resolve) => {
      const id = this.next++;
      this.queue.push({ msg: { ...msg, id }, priority, resolve, id });
      this.dirty = true;
      this.pump();
    });
  }

  /** Tell every worker something, before any job still in the queue. */
  tell(msg) { for (const w of this.workers) w.postMessage(msg); }

  /** Change what waits in the queue (e.g. drop jobs no longer wanted, re-rank by distance).
   *  fn(msg, priority) → the new priority, the same one to leave it be, or null to drop it. */
  reprioritise(fn) {
    this.queue = this.queue.filter((j) => {
      const p = fn(j.msg, j.priority);
      if (p === null) { j.resolve(null); return false; }
      j.priority = p;
      return true;
    });
    this.dirty = true;
  }

  pump() {
    if (!this.queue.length || !this.workers.some((w) => w.busy < 2)) return;       // (nobody free: no need to sort it yet)
    if (this.dirty) { this.queue.sort((a, b) => b.priority - a.priority); this.dirty = false; }
    for (const w of this.workers) {
      while (w.busy < 2 && this.queue.length) {
        const job = this.queue.pop();
        this.waiting.set(job.id, job);
        w.busy++;
        w.postMessage(job.msg);
      }
    }
  }

  get pending() { return this.queue.length + this.waiting.size; }
}
