import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { get } from '@/lib/api';
import { createBoardStore } from '@/lib/deal-board';
import type { Lead, Pipeline } from '@/types';
import type { BoardDeal } from '@/types/crm-views';
import { sendMove } from './api';

type Owner = { id: string; name: string };

/** Pipelines, leads and owners once; deals whenever the query changes. */
export function useBoardData(isAdmin: boolean) {
  const [store] = useState(() => createBoardStore(sendMove));
  const deals = useSyncExternalStore(store.subscribe, store.getDeals);
  const [pipelines, setPipelines] = useState<Pipeline[] | null>(null);
  const [leads, setLeads] = useState<Lead[] | null>(null);
  const [owners, setOwners] = useState<Owner[]>([]);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    get<Pipeline[]>('/pipelines').then((response) => {
      if (response.success && response.data) setPipelines(response.data);
      else setError(response.error || 'Unable to load pipelines');
    });
  }, [attempt]);

  useEffect(() => {
    get<Lead[]>('/leads').then((response) => setLeads(response.data ?? []));
  }, [attempt]);

  useEffect(() => {
    if (!isAdmin) return;
    get<Owner[]>('/users/lookup').then((response) => {
      if (response.data) setOwners(response.data);
    });
  }, [isAdmin]);

  // Others can't list users, so collect the owners of the deals they can see.
  useEffect(() => {
    if (isAdmin) return;
    setOwners((known) => {
      const ids = new Set(known.map((owner) => owner.id));
      const added = deals.flatMap((deal) => {
        if (ids.has(deal.owner.id)) return [];
        ids.add(deal.owner.id);
        return [deal.owner];
      });
      return added.length ? [...known, ...added] : known;
    });
  }, [deals, isAdmin]);

  const retry = useCallback(() => {
    setError('');
    setAttempt((n) => n + 1);
  }, []);

  return { store, deals, pipelines, leads, owners, error, setError, attempt, retry };
}

/** Fetches the board for a query, keeping the last result on screen and ignoring late responses. */
export function useDealList(
  data: ReturnType<typeof useBoardData>,
  query: string | null
) {
  const { store, setError, attempt } = data;
  const [reloads, setReloads] = useState(0);
  const [settled, setSettled] = useState('');
  const [hasLoaded, setHasLoaded] = useState(false);
  const key = `${query}|${reloads}|${attempt}`;

  useEffect(() => {
    if (query === null) return;
    let stale = false;
    const since = store.mark();
    get<BoardDeal[]>(`/deals${query ? `?${query}` : ''}`).then((response) => {
      if (stale) return;
      if (response.success && response.data) {
        store.load(response.data, since);
        setHasLoaded(true);
        setError('');
      } else {
        setError(response.error || 'Unable to load');
      }
      setSettled(key);
    });
    return () => {
      stale = true;
    };
  }, [key, query, setError, store]);

  const reload = useCallback(() => setReloads((n) => n + 1), []);

  return { isBusy: query !== null && settled !== key, hasLoaded, reload };
}

/** Matches the board can't show because they sit in other pipelines, as [pipelineId, count]. */
export function useOtherMatches(query: string | null, pipelineId: string | undefined) {
  const [result, setResult] = useState<{ query: string; counts: Map<string, number> } | null>(null);

  useEffect(() => {
    if (query === null) return;
    let stale = false;
    get<BoardDeal[]>(`/deals?${query}`).then((response) => {
      if (stale || !response.data) return;
      const counts = new Map<string, number>();
      for (const deal of response.data) counts.set(deal.pipelineId, (counts.get(deal.pipelineId) ?? 0) + 1);
      setResult({ query, counts });
    });
    return () => {
      stale = true;
    };
  }, [query]);

  return result && result.query === query ? [...result.counts].filter(([id]) => id !== pipelineId) : [];
}
