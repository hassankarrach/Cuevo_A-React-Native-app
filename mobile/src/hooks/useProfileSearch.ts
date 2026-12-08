import { useEffect, useRef, useState } from 'react';
import type { ProfileSocialApi, SocialProfile } from '../api/profileSocial';

export function useProfileSearch(api: ProfileSocialApi, input: string) {
  const query = input.trim().replace(/^@/, '').trim();
  const enabled = Array.from(query).length >= 2;
  const [page, setPage] = useState({ query: '', items: [] as SocialProfile[], more: false, loading: false, error: '' });
  const next = useRef<() => void>(() => {});
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let pending = false;
    let cursor: string | null = null;
    const seen = new Set<string>();
    setPage({ query, items: [], more: false, loading: true, error: '' });
    async function loadPhotos(items: SocialProfile[]) {
      for (const person of items) {
        if (!active) return;
        if (!person.avatarUri) continue;
        try {
          const avatarUri = await api.readAvatar(person.avatarUri);
          if (active) setPage(previous => ({
            ...previous, items: previous.items.map(item => item.accountId === person.accountId ? { ...item, avatarUri } : item),
          }));
        } catch { /* Keep the fallback when an avatar is unavailable to this viewer. */ }
      }
    }
    async function load() {
      if (!active || pending) return;
      pending = true;
      setPage(previous => ({ ...previous, loading: true, error: '' }));
      try {
        const result = await api.search(query, cursor);
        if (!active) return;
        if (result.nextCursor && seen.has(result.nextCursor)) throw new Error('Could not load the next page of profiles.');
        cursor = result.nextCursor;
        if (cursor) seen.add(cursor);
        setPage(previous => ({
          query, items: [...previous.items, ...result.items.map(item => ({ ...item, avatarUri: null }))], more: !!result.nextCursor, loading: false, error: '',
        }));
        void loadPhotos(result.items);
      } catch (cause) {
        if (active) setPage(previous => ({ ...previous, loading: false, error: cause instanceof Error ? cause.message : 'Could not search profiles.' }));
      } finally { pending = false; }
    }
    next.current = load;
    const timer = setTimeout(load, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [api, enabled, query]);
  const current = enabled && page.query === query;
  return {
    items: current ? page.items : [], loading: enabled && (!current || page.loading), enabled,
    more: current && page.more, error: current ? page.error : '', load: () => next.current(),
  };
}
