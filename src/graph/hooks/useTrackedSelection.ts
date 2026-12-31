import { useMemo, useRef } from 'react';
import { trackEvent, type CommitSelectVia } from '@/shared/telemetry';

type Select = (sha: string) => void;

// Not one event per step: holding down `j` would send dozens of identical events per second.
const STEPPING: ReadonlySet<CommitSelectVia> = new Set<CommitSelectVia>(['keyboard', 'search']);

export function useTrackedSelection(select: Select): Record<CommitSelectVia, Select> {
  const lastVia = useRef<CommitSelectVia | null>(null);
  return useMemo(() => {
    const via =
      (source: CommitSelectVia): Select =>
      (sha) => {
        const continuing = STEPPING.has(source) && lastVia.current === source;
        lastVia.current = source;
        if (!continuing) trackEvent('commit_select', { via: source });
        select(sha);
      };
    return {
      row: via('row'),
      keyboard: via('keyboard'),
      search: via('search'),
      branch_menu: via('branch_menu'),
      context_menu: via('context_menu'),
      detail: via('detail'),
    };
  }, [select, lastVia]);
}
