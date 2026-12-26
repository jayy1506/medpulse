import { useState, useEffect, useCallback, useRef } from 'react';
import { apiClient } from '../api/client';

const queryCache = new Map();
const inFlightQueries = new Map();

export const invalidateQueryPrefix = (prefix = '') => {
  for (const key of Array.from(queryCache.keys())) {
    if (!prefix || key.startsWith(prefix)) {
      queryCache.delete(key);
    }
  }
};

/**
 * Lightweight server-state hook with request deduplication, AbortController cancellation,
 * TTL caching, and manual refetch support.
 */
export const useApiQuery = (endpoint, { enabled = true, ttlMs = 30000 } = {}) => {
  const cached = endpoint ? queryCache.get(endpoint) : null;
  const isFresh = cached && Date.now() - cached.ts < ttlMs;

  const [data, setData] = useState(isFresh ? cached.data : null);
  const [loading, setLoading] = useState(Boolean(enabled && endpoint && !isFresh));
  const [error, setError] = useState('');
  const abortRef = useRef(null);

  const executeFetch = useCallback(
    async ({ force = false } = {}) => {
      if (!enabled || !endpoint) return null;

      const existing = queryCache.get(endpoint);
      if (!force && existing && Date.now() - existing.ts < ttlMs) {
        setData(existing.data);
        setLoading(false);
        setError('');
        return existing.data;
      }

      if (abortRef.current) {
        abortRef.current.abort();
      }
      const controller = new AbortController();
      abortRef.current = controller;

      setLoading(true);
      setError('');

      try {
        let promise = !force ? inFlightQueries.get(endpoint) : null;
        if (!promise) {
          promise = apiClient(endpoint, { signal: controller.signal }).finally(() => {
            inFlightQueries.delete(endpoint);
          });
          inFlightQueries.set(endpoint, promise);
        }

        const res = await promise;
        if (controller.signal.aborted) return null;

        if (!res || res.success === false) {
          throw new Error(res?.error || 'Request failed.');
        }

        queryCache.set(endpoint, { data: res, ts: Date.now() });
        setData(res);
        setError('');
        return res;
      } catch (err) {
        if (err?.name === 'AbortError') return null;
        setError(err?.message || 'Unable to load data.');
        return null;
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    },
    [endpoint, enabled, ttlMs]
  );

  useEffect(() => {
    executeFetch();
    return () => {
      if (abortRef.current) {
        abortRef.current.abort();
      }
    };
  }, [executeFetch]);

  const refetch = useCallback(() => executeFetch({ force: true }), [executeFetch]);

  return { data, loading, error, refetch };
};
