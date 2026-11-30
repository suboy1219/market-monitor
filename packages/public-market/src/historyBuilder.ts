import { HistoryPoint, HistoryRequest, HistorySnapshot, historyInstrument, historyStart, parseHistorySnapshot } from '@market-monitor/core';

export function buildHistorySnapshot(request: HistoryRequest, values: Omit<HistoryPoint, 'change'>[], source: string, demo: boolean, now: number): HistorySnapshot {
  const validated = parseHistorySnapshot({ ok: true, schemaVersion: 1, ...request, points: values, source, demo }, request, now);
  const def = historyInstrument(request);
  const points = validated.points.map((row, i, all) => {
    const previous = all[i - 1];
    return { ...row, change: !previous ? null : def.changeUnit === 'points' ? row.close - previous.close : previous.close === 0 ? null : (row.close / previous.close - 1) * 100 };
  }).filter(row => row.date >= new Date(historyStart(request.range, now)).toISOString().slice(0, 10));
  if (!points.length) throw new Error('History unavailable');
  return { ...validated, points };
}
