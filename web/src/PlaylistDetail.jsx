import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, LockSimple, MusicNote, Plus, Trash } from '@phosphor-icons/react';
import { useResource } from './useResource';
import { useSongDetails } from './songDetails';
import { PlaylistCover } from './Home';
import { InvitePeople } from './Invitations';

export default function PlaylistDetail({ accountId, service, id }) {
  const reader = useMemo(() => ({ read: playlistId => service.playlists.get(playlistId) }), [service]);
  const { snapshot: playlist, error, refresh, live } = useResource(reader, accountId, id, 'playlist');
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searchError, setSearchError] = useState('');
  const [people, setPeople] = useState({});
  const pending = useRef(false);
  const canEdit = !!playlist?.permissions.canEdit;
  const tracks = useSongDetails(service, playlist?.entries.map(entry => entry.songId) ?? []);
  const memberKey = playlist ? [...new Set([playlist.ownerAccountId, ...playlist.collaboratorIds])].join(',') : '';
  useEffect(() => {
    let active = true;
    void Promise.all((memberKey ? memberKey.split(',') : []).map(async personId => [personId, await service.person(personId).catch(() => '')])).then(items => {
      if (active) setPeople(Object.fromEntries(items));
    });
    return () => { active = false; };
  }, [memberKey, service]);

  useEffect(() => {
    const keyword = query.trim();
    if (!editing || !canEdit || !keyword) return;
    let active = true;
    const timer = setTimeout(() => {
      void service.request(`/api/v1/songs?limit=12&q=${encodeURIComponent(keyword)}`).then(page => {
        if (!active) return;
        setResults(Array.isArray(page.items) ? page.items : []);
        setSearchError('');
      }).catch(cause => { if (active) setSearchError(cause.message); });
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [query, editing, canEdit, service]);

  async function update(operation) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setNotice('');
    try { await operation(); }
    catch (cause) { setNotice(cause.status === 409 ? 'The playlist changed. Review the latest version and try again.' : cause.message); }
    finally {
      await refresh();
      setBusy(false);
      pending.current = false;
    }
  }

  if (!playlist) return <section className="empty">
    <MusicNote weight="fill" size={32} /><h1>{error ? 'Playlist unavailable' : 'Loading playlist…'}</h1>
    {error && <><p role="alert">{error}</p><button className="ghost" onClick={() => void refresh()}>Try again</button></>}
  </section>;

  return <>
    <section className="playlist-heading">
      <PlaylistCover playlist={playlist} songs={tracks} />
      <div>
        <h1>{playlist.name}{playlist.visibility === 'private' && <LockSimple weight="fill" size={19} />}</h1>
        <p>{playlist.entries.length} songs · {Math.round(Object.values(tracks).reduce((total, track) => total + (track?.durationMs || 0), 0) / 60000)} min</p>
        <p className="playlist-creator">by {people[playlist.ownerAccountId] || (playlist.ownerAccountId === accountId ? 'you' : 'the creator')}</p>
      </div>
    </section>
    {playlist.description && <p className="playlist-description">{playlist.description}</p>}
    <section className="playlist-collaborators">
      <div className="invite-heading"><h2>Collaborators</h2>{playlist.permissions.canManage && <InvitePeople kind="playlist" snapshot={playlist} service={service} onChanged={refresh} />}</div>
      <ul>{memberKey.split(',').map(memberId => {
        const name = memberId === accountId ? 'You' : people[memberId] || (memberId === playlist.ownerAccountId ? 'Creator' : 'Collaborator');
        return <li key={memberId}><span className="avatar">{name[0]?.toUpperCase()}</span>{name}</li>;
      })}</ul>
      <p>{playlist.editPolicy === 'owner' ? 'Only the creator can edit songs' : playlist.editPolicy === 'collaborators' ? 'Invited collaborators can edit songs' : 'Everyone with access can edit songs'}</p>
    </section>
    {(notice || error) && <p className="error room-error" role="alert">{notice || error}</p>}
    <section className="panel playlist-tracks">
      <header className="panel-heading"><div><h2>Songs</h2><p>{playlist.entries.length} tracks</p></div><div className="queue-actions"><span className="sync"><span className={live ? 'connected' : ''} />{live ? 'Live' : 'Syncing'}</span>
        {canEdit && <button className="ghost" disabled={busy} onClick={() => setEditing(value => !value)}>{editing ? 'Done' : 'Edit songs'}</button>}
      </div></header>
      {editing && canEdit && <div className="catalog-picker">
        <label>Find a song to add<input type="search" placeholder="Search songs" value={query} maxLength={100} onChange={event => { setResults([]); setSearchError(''); setQuery(event.target.value); }} /></label>
        {searchError && <p role="alert" className="error">{searchError}</p>}
        <ul>{results.map(song => {
          const added = playlist.entries.some(entry => entry.songId === song.id);
          return <li key={song.id}><div className="track-title"><strong>{song.title}</strong><small>{song.artist}</small></div>
            <button className="ghost" disabled={added || busy} onClick={() => void update(() => service.playlists.add(playlist, song.id))}><Plus weight="bold" /> {added ? 'Added' : 'Add'}</button></li>;
        })}</ul>
      </div>}
      {!playlist.entries.length && <p className="queue-empty">This playlist is empty.</p>}
      <ol className="playlist-track-list">{playlist.entries.map((entry, index) => {
        const track = tracks[entry.songId];
        const title = track?.title ?? (track === null ? 'Song details unavailable' : 'Loading song…');
        return <li key={entry.id}><span className="rank">{index + 1}</span><span className="track-icon">{track?.cover ? <img src={track.cover} alt="" /> : <MusicNote weight="fill" size={18} />}</span>
          <div className="track-title"><strong>{title}</strong>{track?.artist && <small>{track.artist}</small>}</div>
          {editing && canEdit && <div className="votes">
            <button disabled={busy || index === 0} aria-label={`Move ${title} up`} onClick={() => void update(() => service.playlists.move(playlist, entry.songId, -1))}><ArrowUp weight="bold" /></button>
            <button disabled={busy || index === playlist.entries.length - 1} aria-label={`Move ${title} down`} onClick={() => void update(() => service.playlists.move(playlist, entry.songId, 1))}><ArrowDown weight="bold" /></button>
            <button disabled={busy} aria-label={`Remove ${title}`} onClick={() => void update(() => service.playlists.remove(playlist, entry.songId))}><Trash weight="fill" /></button>
          </div>}
        </li>;
      })}</ol>
    </section>
  </>;
}
