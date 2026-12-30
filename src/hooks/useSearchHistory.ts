import { useCallback, useEffect, useState } from 'react';

const SEARCH_HISTORY_KEY = 'iktunes_search_history_v1';
const MAX_HISTORY_ITEMS = 12;

function loadInitialHistory(): string[] {
  try {
    const raw = window.localStorage.getItem(SEARCH_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is string => typeof item === 'string' && item.trim().length >= 2)
      .slice(0, MAX_HISTORY_ITEMS);
  } catch {
    return [];
  }
}

export function useSearchHistory() {
  const [history, setHistory] = useState<string[]>(loadInitialHistory);

  useEffect(() => {
    try {
      window.localStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify(history));
    } catch {
      // Ignore storage quota errors
    }
  }, [history]);

  const addQuery = useCallback((raw: string) => {
    const cleaned = raw.trim().slice(0, 80);
    if (cleaned.length < 2) return;
    setHistory((prev) => {
      const lower = cleaned.toLowerCase();
      if (prev[0]?.toLowerCase() === lower) return prev;
      const filtered = prev.filter((item) => item.toLowerCase() !== lower);
      return [cleaned, ...filtered].slice(0, MAX_HISTORY_ITEMS);
    });
  }, []);

  const removeQuery = useCallback((target: string) => {
    const lower = target.toLowerCase();
    setHistory((prev) => prev.filter((item) => item.toLowerCase() !== lower));
  }, []);

  const clearHistory = useCallback(() => {
    setHistory([]);
  }, []);

  return {
    history,
    addQuery,
    removeQuery,
    clearHistory,
  };
}
