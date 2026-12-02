import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

// The displayed deadline also drives polling, including after manual refreshes.
export function useAutoRefresh(load: () => Promise<void>, everySec: number, enabled: boolean) {
  const [now, setNow] = useState(Date.now());
  const [remaining, setRemaining] = useState<number | null>(null);
  const run = useRef<(() => Promise<void>) | null>(null);
  const refresh = useCallback(() => run.current?.() ?? Promise.resolve(), []);

  useEffect(() => {
    setRemaining(null);
    if (!enabled) return;
    let alive = true, deadline: number | null = null;
    let pending: Promise<void> | null = null;
    const request = () => {
      if (pending) return pending;
      deadline = null; setRemaining(null); setNow(Date.now());
      pending = Promise.resolve().then(load).finally(() => {
        pending = null;
        if (!alive) return;
        const time = Date.now();
        deadline = time + everySec * 1000;
        setNow(time); setRemaining(everySec);
      });
      return pending;
    };
    run.current = request;
    const timer = setInterval(() => {
      if (AppState.currentState !== 'active') return;
      const time = Date.now(); setNow(time);
      if (deadline === null) return;
      if (time >= deadline) void request();
      else setRemaining(Math.ceil((deadline - time) / 1000));
    }, 1000);
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') void request();
    });
    void request();
    return () => {
      alive = false; clearInterval(timer); sub.remove();
      if (run.current === request) run.current = null;
    };
  }, [load, everySec, enabled]);

  return { refresh, now, countdown: !enabled ? '等待刷新' : remaining === null ? '更新中…' : `${remaining} 秒后刷新` };
}
