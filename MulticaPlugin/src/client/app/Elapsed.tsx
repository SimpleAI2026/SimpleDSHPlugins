import { useEffect, useState } from 'react';
import { formatRunDuration } from '@multica/views/issues/components/issue-run-timeline';

/** Time since a Run started. Only this text re-renders as the clock moves. */
export function Elapsed({ since }: { since: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const start = Date.parse(since);
  return <span className="multica-elapsed">{formatRunDuration(Number.isFinite(start) ? Math.max(0, now - start) : null)}</span>;
}
