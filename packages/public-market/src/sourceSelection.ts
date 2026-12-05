import { IndexQuote } from '@market-monitor/core';

export interface QuoteSource { id: string; load: () => Promise<IndexQuote | undefined> }
interface Health {
  recent: boolean[];
  latencyMs: number;
  quality: number;
  failures: number;
  checkedAt: number;
}
interface Result { id: string; quote?: IndexQuote; quality: number }

// One selector per instrument and network scope. A full probe establishes the
// baseline; ordinary refreshes use the proven source without waiting for losers.
export class QuoteSourceSelector {
  private health = new Map<string, Health>();
  private probedAt: number | undefined;
  constructor(private now: () => number = Date.now, private probeEveryMs = 15 * 60000) {}

  report(): object[] {
    return [...this.health].map(([id, health]) => ({ id,
      samples: health.recent.length, successes: health.recent.filter(Boolean).length,
      latencyMs: Math.round(health.latencyMs), quality: health.quality,
      consecutiveFailures: health.failures, checkedAt: health.checkedAt }));
  }

  private score(id: string): number {
    const health = this.health.get(id);
    if (!health) return Infinity;
    const failures = health.recent.filter(success => !success).length / health.recent.length;
    return health.latencyMs + failures * 5000 + health.failures * 10000;
  }

  private async attempt(source: QuoteSource, quality: (quote: IndexQuote) => number): Promise<Result> {
    const started = this.now();
    let quote: IndexQuote | undefined, grade = 0;
    try {
      quote = await source.load();
      grade = quote ? quality(quote) : 0;
    } catch (error) {
      // Page hiding/cancelling the winning round is not a provider outage.
      if (/abort/i.test(String(error))) return { id: source.id, quality: 0 };
    }
    const old = this.health.get(source.id), elapsed = Math.max(1, this.now() - started);
    this.health.set(source.id, {
      recent: [...(old?.recent || []), grade > 0].slice(-8),
      latencyMs: grade > 0 ? old && old.quality > 0 ? old.latencyMs * 0.7 + elapsed * 0.3 : elapsed : old?.latencyMs ?? elapsed,
      quality: grade, failures: grade > 0 ? 0 : (old?.failures || 0) + 1, checkedAt: this.now(),
    });
    return { id: source.id, quote, quality: grade };
  }

  async select(sources: QuoteSource[], quality: (quote: IndexQuote) => number): Promise<IndexQuote | undefined> {
    if (!sources.length) return undefined;
    if (this.probedAt === undefined || this.now() - this.probedAt >= this.probeEveryMs || !this.health.size) {
      this.probedAt = this.now();
      const results = await Promise.all(sources.map(source => this.attempt(source, quality)));
      const valid = results.filter(result => result.quote && result.quality > 0)
        .sort((a, b) => b.quality - a.quality || this.score(a.id) - this.score(b.id));
      if (valid.length) return valid[0].quote;
      return results.map(result => result.quote).filter((quote): quote is IndexQuote => !!quote).sort((a, b) => b.ts - a.ts)[0];
    }
    const ranked = sources.slice().sort((a, b) => (this.health.get(b.id)?.quality || 0) - (this.health.get(a.id)?.quality || 0) || this.score(a.id) - this.score(b.id));
    const primary = await this.attempt(ranked[0], quality);
    if (primary.quality > 0) return primary.quote;
    // An unhealthy preferred source triggers an immediate race of the reserves.
    // Do not wait for slow losers once a usable quote has arrived.
    return new Promise(resolve => {
      let remaining = ranked.length - 1, done = false, best = primary.quote;
      if (!remaining) { resolve(best); return; }
      for (const source of ranked.slice(1)) {
        this.attempt(source, quality).then(result => {
          if (result.quote && (!best || result.quote.ts > best.ts)) best = result.quote;
          if (!done && result.quality > 0) { done = true; resolve(result.quote); }
          if (--remaining === 0 && !done) resolve(best);
        });
      }
    });
  }
}
