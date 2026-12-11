import PublicProfile from './PublicProfile';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/router';
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Bell, Broadcast, DoorOpen, Eye, EyeSlash, Headphones, House, LockSimple,
  MagnifyingGlass, MusicNote, Pause, Play, Playlist, SkipForward, ArrowClockwise, User, Users, X,
} from '@phosphor-icons/react';
import { apiUrl, createOperationId, roomService, session, updateRoomQueue } from './api';
import { useProfileSearch } from '../../mobile/src/hooks/useProfileSearch';
import { useResource } from './useResource';
import { useAccountEvents } from './useAccountEvents';
import { InvitationInbox, InvitePeople } from './Invitations';
import { Home, PlaylistsList, RoomsList } from './Home';
import PlaylistDetail from './PlaylistDetail';
import { AccountMenu, Help, Notifications, Profile, Settings, Sheet } from './Account';
import { updateRoomPlayback } from '../../mobile/src/api/serverRoomPlayback';
import RoomAudio from './RoomAudio';
import { AccountBadges, PlusPage } from './Plus';
import { useSongDetails } from './songDetails';
import mascot from '../../mobile/assets/avatars/cuevo-mascot.png';
import wordmark from '../../mobile/assets/brand/cuevo-flow-wordmark.png';
import AuthLayout from './AuthLayout';


const displayTime = seconds => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
const formatError = cause => cause?.status === 409 ? 'The room changed while you were acting. Review the updated queue and try again.' : cause?.message ?? 'Something went wrong. Try again.';

function Brand() {
  return <img className="wordmark" src={wordmark.src} alt="Cuevo" />;
}

function Login() {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const pending = useRef(false);

  async function signIn(event) {
    event.preventDefault();
    if (pending.current) return;
    const fields = new FormData(event.currentTarget);
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      await session.login(String(fields.get('email')), String(fields.get('password')));
    } catch (cause) {
      setError(formatError(cause));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return <AuthLayout>
        <h1>Log in</h1>
        <p>Build shared playlists and vote for what plays next.</p>
        <form onSubmit={signIn}>
          <div className="login-field"><User weight="fill" size={21} /><input type="email" name="email" aria-label="Email address" autoComplete="email" placeholder="Email address" required /></div>
          <div className="login-field"><LockSimple weight="fill" size={21} /><input type={showPassword ? 'text' : 'password'} name="password" aria-label="Password" autoComplete="current-password" placeholder="Password" required />
            <button type="button" className="field-toggle" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword(value => !value)}>
              {showPassword ? <EyeSlash weight="fill" size={22} /> : <Eye weight="fill" size={22} />}
            </button>
          </div>
          {!apiUrl && <p role="alert" className="error">The web API address is missing.</p>}
          {error && <p role="alert" className="error">{error}</p>}
          <button className="primary" disabled={busy || !apiUrl}>{busy ? 'Signing in…' : 'Log in'}<ArrowRight weight="bold" size={18} /></button>
        </form>
        <p className="auth-switch">New to Cuevo? <Link className="text-button" href="/signup">Sign up</Link></p>
  </AuthLayout>;
}

function useCollection(load, query, enabled = true, version = 0) {
  const [state, setState] = useState({ items: [], loading: true, error: '' });
  const [attempt, setAttempt] = useState(0);
  const previous = useRef({ load, query, enabled });
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    const changedQuery = previous.current.load !== load || previous.current.query !== query || !previous.current.enabled;
    previous.current = { load, query, enabled };
    setState(current => changedQuery ? { items: [], loading: true, error: '' } : { ...current, loading: current.items.length === 0, error: '' });
    const timer = setTimeout(() => {
      load(query).then(items => { if (active) setState({ items, loading: false, error: '' }); })
        .catch(cause => { if (active) setState({ items: [], loading: false, error: formatError(cause) }); });
    }, query ? 250 : 0);
    return () => { active = false; clearTimeout(timer); };
  }, [load, query, attempt, enabled, version]);
  return { ...state, retry: () => setAttempt(value => value + 1) };
}

const navigation = [
  { page: 'home', label: 'Home', Icon: House },
  { page: 'rooms', label: 'Rooms', Icon: Broadcast },
  { page: 'playlists', label: 'Playlists', Icon: Playlist },
];

function SearchProfilePhoto({ person }) {
  const [failedPhoto, setFailedPhoto] = useState(null);
  if (person.avatarUri && person.avatarUri !== failedPhoto) {
    return <img className="profile-result-avatar" src={person.avatarUri} alt="" onError={() => setFailedPhoto(person.avatarUri)} />;
  }
  const initials = person.displayName.trim().split(/\s+/u).slice(0, 2).map(word => Array.from(word)[0]).join('');
  return <span className="profile-result-avatar" aria-hidden="true">{initials.toLocaleUpperCase()}</span>;
}

function SearchPage({ changeSearch, query, loaders, service, accountId, versions }) {
  const keyword = query.trim();
  const rooms = useCollection(loaders.rooms, keyword, !!keyword, versions.rooms);
  const playlists = useCollection(loaders.playlists, keyword, !!keyword, versions.playlists);
  const people = useProfileSearch(service.profiles, keyword);
  const loading = rooms.loading || playlists.loading || people.loading;
  const failures = [['Profiles', people.error, people.load], ['Rooms', rooms.error, rooms.retry], ['Playlists', playlists.error, playlists.retry]].filter(([, error]) => error);
  const empty = !rooms.items.length && !playlists.items.length && !people.items.length;
  return <section className="search-page" aria-labelledby="search-heading">
    <header className="search-header"><h1 id="search-heading" className="page-title">Search</h1>
    <form className="navbar-search" role="search" onSubmit={event => event.preventDefault()}>
            <MagnifyingGlass weight="bold" size={18} />
            <input autoFocus type="search" aria-label="Search Cuevo" placeholder="Search rooms, playlists, and profiles" maxLength={100} value={query} onChange={event => changeSearch(event.target.value)} />
    </form></header>
    {keyword && <div className="search-results">
      {loading && <p className="muted" role="status">Searching…</p>}
      {failures.map(([label, error, retry]) => <p key={label} role="alert">{label}: {error} <button className="text-button" onClick={retry}>Retry</button></p>)}
      {!loading && !failures.length && empty && <p role="status">No matches for “{keyword}”.</p>}
      {people.items.length > 0 && <section className="profile-results" aria-label="Profile results">
        <h2>Profiles</h2>
        <ul className="profile-result-list">{people.items.map(person => <li key={person.accountId}>
          <Link className="profile-result-row" href={{ pathname: '/profile/[id]', query: { id: person.accountId, q: query } }}>
            <SearchProfilePhoto person={person} />
            <span className="profile-result-name"><strong>{person.displayName} <AccountBadges verified plusActive={person.isPlus} /></strong><small>@{person.username}</small></span>
            <ArrowRight weight="bold" size={18} aria-hidden="true" />
          </Link>
        </li>)}</ul>
        {people.more && !people.error && <button className="text-button" disabled={people.loading} onClick={people.load}>Load more profiles</button>}
      </section>}
      {rooms.items.length > 0 && <RoomsList {...rooms} />}
      {playlists.items.length > 0 && <PlaylistsList {...playlists} service={service} accountId={accountId} />}
    </div>}
  </section>;
}

function Workspace({ account }) {
  const service = useMemo(() => roomService(account.id), [account.id]);
  const loaders = useMemo(() => ({
    rooms: async query => (await service.rooms.list(query)).filter(room => room.status === 'active'),
    playlists: query => service.playlists.list(query),
  }), [service]);
  const router = useRouter();
  const route = {
    page: router.pathname.split('/')[1] || 'home',
    id: router.query.id,
    query: String(router.query.q ?? '').slice(0, 100),
  };
  const [query, setQuery] = useState('');
  const [profile, setProfile] = useState(null);
  const [profileState, setProfileState] = useState('loading');
  const [sheet, setSheet] = useState('');
  const [unread, setUnread] = useState(0);
  const [versions, setVersions] = useState({ notifications: 0, rooms: 0, playlists: 0 });
  const [friendshipVersion, setFriendshipVersion] = useState(0);
  const [plan, setPlan] = useState(null);
  const [dark, setDark] = useState(() => localStorage.getItem('cuevo.appearance') === 'dark');
  const keyword = query.trim();
  const rooms = useCollection(loaders.rooms, route.page === 'rooms' ? keyword : '', true, versions.rooms);
  const playlists = useCollection(loaders.playlists, route.page === 'playlists' ? keyword : '', true, versions.playlists);
  useAccountEvents(account.id, streams => {
    setVersions(current => {
      const next = { ...current };
      streams.forEach(stream => { next[stream]++; });
      return next;
    });
    if (streams.includes('notifications')) setFriendshipVersion(value => value + 1);
  });
  const searchOpen = route.page === 'search';
  const collectionSearch = <label className="search collection-search">
    <MagnifyingGlass weight="bold" size={18} />
    <input type="search" aria-label={`Search ${route.page}`} placeholder={`Search ${route.page}`} maxLength={100} value={query} onChange={event => setQuery(event.target.value)} />
  </label>;
  const tab = { room: 'rooms', playlist: 'playlists' }[route.page] ?? route.page;

  useEffect(() => {
    setQuery('');
  }, [router.pathname]);

  const reloadProfile = useCallback(async () => {
    try {
      setProfile(await service.profiles.profile());
      setProfileState('ready');
    } catch (cause) {
      setProfile(null);
      setProfileState(cause.status === 404 ? 'missing' : 'error');
    }
  }, [service]);
  useEffect(() => { void reloadProfile(); }, [reloadProfile]);
  useEffect(() => {
    let active = true;
    void service.request('/api/v1/subscriptions/me').then(result => { if (active) setPlan(result); }).catch(() => undefined);
    void service.notifications.count().then(count => { if (active) setUnread(count); }).catch(() => undefined);
    return () => { active = false; };
  }, [service]);
  useEffect(() => {
    let active = true;
    void service.notifications.count().then(count => { if (active) setUnread(count); }).catch(() => undefined);
    return () => { active = false; };
  }, [service, versions.notifications]);
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    try { localStorage.setItem('cuevo.appearance', dark ? 'dark' : 'light'); } catch { /* Browser storage may be unavailable. */ }
    return () => { delete document.documentElement.dataset.theme; };
  }, [dark]);
  const nameParts = profile?.displayName?.trim().split(/\s+/) ?? [];
  const shortName = nameParts.length > 1 ? `${nameParts[0]} ${Array.from(nameParts.at(-1))[0]}.` : nameParts[0] || account.email;
  function changeSearch(value) {
    void router.replace({ pathname: '/search', query: value ? { q: value } : {} }, undefined, { shallow: true, scroll: false });
  }

  async function signOut() {
    try { await session.logout(); }
    finally { await router.replace('/'); }
  }

  return <div className="workspace">
    <header className="topbar">
      <div className="topbar-content">
        <Link className="brand-link" href="/" aria-label="Cuevo Home"><Brand /></Link>
        <nav className="main-nav" aria-label="Main navigation">
          {navigation.map(({ page, label, Icon }) => <Link key={page} href={page === 'home' ? '/' : `/${page}`} aria-current={tab === page ? 'page' : undefined}>
            <Icon weight="fill" size={19} /><span>{label}</span>
          </Link>)}
        </nav>
        <div className="topbar-right">
          <Link className="icon-button" href="/search" aria-label="Search rooms, playlists, and profiles"><MagnifyingGlass weight="bold" size={25} /></Link>
          <button className="icon-button notification-trigger" aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'} onClick={() => setSheet('notifications')}>
            <Bell weight="fill" size={25} />{unread > 0 && <span aria-hidden="true" />}
          </button>
          <div className="account-greeting">
            <button className="account-trigger" aria-label="Open account menu" aria-expanded={sheet === 'account'} onClick={() => setSheet('account')}><img src={profile?.avatarUri || mascot.src} alt="" /></button>
            <div className="account-copy"><small>Hello,</small><div className="greeting-name"><strong title={account.email}>{shortName}</strong><AccountBadges verified plusActive={plan?.currentOffer?.planId === 'plus'} /></div></div>
          </div>
        </div>
      </div>
    </header>
    {sheet === 'account' && <AccountMenu close={() => setSheet('')} dark={dark} toggleTheme={() => setDark(value => !value)} logOut={signOut} />}
    {sheet === 'notifications' && <Notifications service={service} refreshVersion={versions.notifications} close={() => setSheet('')} updateCount={setUnread} onFriendshipChanged={() => setFriendshipVersion(value => value + 1)} />}
    <main className="main-content">
      {router.pathname === '/profile/[id]' && typeof route.id === 'string' && <PublicProfile key={route.id} id={route.id} service={service} query={route.query} friendshipVersion={friendshipVersion} />}
      {router.pathname === '/profile' && <Profile profileState={profileState} setupComplete={account.profileCompleted} service={service} profile={profile} reload={reloadProfile} />}
      {route.page === 'settings' && <Settings service={service} profile={profile} reload={reloadProfile} />}
      {route.page === 'help' && <Help />}
      {route.page === 'subscription' && <PlusPage plan={plan} />}
      {route.page === 'home' && <Home service={service} rooms={rooms} playlists={playlists} accountId={account.id} />}
      {searchOpen && <SearchPage changeSearch={changeSearch} query={route.query} loaders={loaders} service={service} accountId={account.id} versions={versions} />}
      {route.page === 'rooms' && <><InvitationInbox kind="room" service={service} version={versions.rooms} onChanged={rooms.retry} /><RoomsList {...rooms} controls={collectionSearch} /></>}
      {route.page === 'playlists' && <><InvitationInbox kind="playlist" service={service} version={versions.playlists} onChanged={playlists.retry} /><PlaylistsList {...playlists} service={service} accountId={account.id} controls={collectionSearch} /></>}
      {route.page === 'room' && <><Link className="back-link" href="/rooms"><ArrowLeft weight="bold" size={18} /> Rooms</Link><Room key={route.id} account={account} service={service} id={route.id} /></>}
      {route.page === 'playlist' && <><Link className="back-link" href="/playlists"><ArrowLeft weight="bold" size={18} /> Playlists</Link><PlaylistDetail key={route.id} accountId={account.id} service={service} id={route.id} /></>}
    </main>
  </div>;
}

function Room({ account, service, id }) {
  const { snapshot, error, live, refresh } = useResource(service, account.id, id);
  const [names, setNames] = useState({});
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [seek, setSeek] = useState(null);
  const [suggesting, setSuggesting] = useState(false);
  const [search, setSearch] = useState('');
  const [matches, setMatches] = useState([]);
  const [catalogError, setCatalogError] = useState('');
  const mounted = useRef(true);
  const audioActions = useRef(Promise.resolve());
  const artwork = useSongDetails(service, snapshot ? [...snapshot.queue.items, snapshot.queue.currentEntry].filter(Boolean).map(entry => entry.songId) : []);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    if (!suggesting || !search.trim()) return;
    let active = true;
    const timer = setTimeout(() => {
      void service.request(`/api/v1/songs?limit=15&q=${encodeURIComponent(search.trim())}`).then(page => {
        if (active) setMatches(Array.isArray(page.items) ? page.items : []);
      }).catch(cause => { if (active) setCatalogError(formatError(cause)); });
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [search, suggesting, service]);
  const pending = useRef(false);
  const participantIds = snapshot?.room.participants.map(person => person.accountId).join(',') ?? '';

  useEffect(() => {
    if (snapshot && !snapshot.room.permissions.canVote) setSuggesting(false);
  }, [snapshot?.room.permissions.canVote]);

  useEffect(() => {
    let active = true;
    const ids = participantIds ? participantIds.split(',') : [];
    void Promise.all(ids.map(async personId => [personId, await service.person(personId).catch(() => '')])).then(values => {
      if (active) setNames(Object.fromEntries(values));
    });
    return () => { active = false; };
  }, [participantIds, service]);

  useEffect(() => {
    if (!snapshot) return;
    function tick() {
      const extra = snapshot.playback.status === 'playing' ? performance.now() - snapshot.receivedAt : 0;
      setElapsed((snapshot.playback.positionMs + extra) / 1000);
    }
    tick();
    if (snapshot.playback.status !== 'playing') return;
    const timer = setInterval(tick, 250);
    return () => clearInterval(timer);
  }, [snapshot]);

  async function mutate(operation) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setNotice('');
    try { await operation(); }
    catch (cause) { setNotice(formatError(cause)); }
    finally {
      await refresh();
      pending.current = false;
      setBusy(false);
    }
  }

  if (!snapshot) return <section className="empty">
    <Broadcast weight="fill" size={34} /><h1>{error ? 'Room unavailable' : 'Loading room…'}</h1>
    {error && <><p role="alert">{error}</p><button className="ghost" onClick={() => void refresh()}>Try again</button></>}
  </section>;

  const { room, queue, playback } = snapshot;
  const active = room.status === 'active';
  const track = queue.currentEntry?.id === playback.currentEntryId ? queue.currentEntry : null;
  const featured = track ?? queue.items[0];
  const duration = (featured?.durationMs ?? 0) / 1000;
  const isHost = active && room.permissions.canManage;
  const playing = playback.status === 'playing';
  const canPause = playing || playback.status === 'starting';
  const stream = isHost && track && playback.transitionId && canPause;
  const status = !active ? 'Room ended' : playback.status === 'starting' ? 'Starting playback…' : playback.status === 'error' ? 'Audio unavailable' : !featured ? 'Queue is empty' : !track ? 'Ready to play' : playing ? 'Now playing' : 'Paused';
  function playbackCommand(expected, action) {
    return updateRoomPlayback(service.request, expected, action, () => mounted.current);
  }
  function reportAudio(expected, action) {
    audioActions.current = audioActions.current.then(async () => {
      try { await playbackCommand(expected, action); }
      catch (cause) { if (mounted.current) setNotice(formatError(cause)); }
      finally { if (mounted.current) await refresh(); }
    });
  }
  function restart() {
    void mutate(async () => {
      const result = await playbackCommand(playback, { type: 'seek', positionMs: 0 });
      setSeek({ transitionId: result.transitionId, seconds: result.positionMs / 1000 });
    });
  }
  const position = Math.min(Math.max(elapsed, 0), duration);
  const host = names[room.hostAccountId] || 'the host';
  const vote = (entry, value) => mutate(() => updateRoomQueue(service.request, queue, createOperationId(),
    { type: 'vote', entryId: entry.id, value: entry.myVote === value ? 0 : value }));

  return <>
    <header className="room-title-bar">
      <h1>{room.name}{room.visibility === 'private' && <LockSimple weight="fill" size={17} />}</h1>
      {active && room.permissions.canInvite && <InvitePeople kind="room" snapshot={room} service={service} onChanged={refresh} />}
      {active && room.permissions.canJoin && <button className="primary room-action" disabled={busy} onClick={() => void mutate(() => service.rooms.join(room))}>Join room <ArrowRight weight="bold" size={17} /></button>}
      {active && room.permissions.canLeave && <button className="ghost room-action" disabled={busy} onClick={() => void mutate(() => service.rooms.leave(room))}><DoorOpen weight="fill" size={17} /> Leave</button>}
    </header>
    {(notice || error) && <p role="alert" className="error room-error">{notice || error} <button className="text-button" onClick={() => { setNotice(''); void refresh(); }}>Refresh</button></p>}
    {active && room.viewerRole === 'visitor' && <p className="muted">Join this room to suggest songs and vote.</p>}
    <div className="room-layout">
      <div className="room-aside">
        <section className="panel people">
          <header className="panel-heading"><h2>Participants</h2><span className="participant-total">{room.participantsCount}</span></header>
          <ul>
            {room.participants.map(person => {
              const label = names[person.accountId] || (person.role === 'host' ? host : 'Listener');
              return <li key={person.accountId}><span className="avatar">{label.trim()[0]?.toUpperCase() || 'C'}</span>
                <strong>{person.accountId === account.id ? 'You' : label}</strong><small>{person.role === 'host' ? 'Host' : 'Member'}</small>
              </li>;
            })}
          </ul>
        </section>
      </div>
      <section className="room-player">
        <p className="room-host">Hosted by {host}</p>
        <div className="room-player-main">
          <div><p>{status}</p><h2>{featured?.title ?? 'Make room for music.'}</h2><p>{featured?.artist ?? 'Suggest a song to get started'}</p></div>
          <span className={`room-player-record${playing ? ' spinning' : ''}`} aria-hidden="true">
            <span>{featured && artwork[featured.songId]?.cover && <img src={artwork[featured.songId].cover} alt="" />}</span>
          </span>
        </div>
        <div className="room-player-controls"><p>{!active ? 'Playback ended' : isHost ? 'Playing on your device' : `${host} controls playback`}</p>
          <div>
            <button aria-label="Restart song" disabled={!isHost || !track || busy} onClick={restart}><ArrowClockwise weight="bold" size={21} /></button>
            <button className="play-key" aria-label={canPause ? 'Pause playback' : 'Start playback'} disabled={!isHost || !featured || busy} onClick={() => void mutate(() => playbackCommand(playback, { type: canPause ? 'pause' : 'play' }))}>{canPause ? <Pause weight="fill" size={23} /> : <Play weight="fill" size={23} />}</button>
            <button aria-label="Next song" disabled={!isHost || !track || busy} onClick={() => void mutate(() => playbackCommand(playback, { type: 'skip' }))}><SkipForward weight="fill" size={21} /></button>
          </div>
        </div>
        <div className="timeline"><progress aria-label="Song progress" value={position} max={duration || 1} /><span>{displayTime(position)}</span><span>{displayTime(duration)}</span></div>
        {stream && <RoomAudio key={playback.transitionId} request={service.request} songId={track.songId} snapshot={playback} seek={seek} onEvent={reportAudio} onProgress={(_id, seconds) => setElapsed(seconds)} />}
      </section>
      <section className="panel queue">
        <header className="panel-heading">
          <div><h2>Up next</h2><p>{queue.items.length} {queue.items.length === 1 ? 'track' : 'tracks'} up next</p></div>
          {active && <div className="queue-actions"><span className="sync"><span className={live ? 'connected' : ''} />{live ? 'Live' : 'Syncing'}</span>
            {room.permissions.canVote && <button className="ghost" onClick={() => setSuggesting(true)}>+ Suggest</button>}</div>}
        </header>
        {queue.items.length === 0 && <div className="queue-empty"><MusicNote weight="fill" size={27} /><p>The queue is empty.</p></div>}
        {queue.items.length > 0 && <ol className="queue-list">
          {queue.items.map((entry, index) => <li key={entry.id}>
            <span className="rank">{String(index + 1).padStart(2, '0')}</span>
            <span className="track-icon">{artwork[entry.songId]?.cover ? <img src={artwork[entry.songId].cover} alt="" /> : <MusicNote weight="fill" size={18} />}</span>
            <div className="track-title"><strong>{entry.title}</strong><small>{entry.artist}</small></div>
            <time>{displayTime(entry.durationMs / 1000)}</time>
            <div className="votes">
              {active && room.permissions.canVote && <button disabled={busy} aria-label={`Upvote ${entry.title}`} aria-pressed={entry.myVote === 1} onClick={() => void vote(entry, 1)}><ArrowUp weight="bold" /></button>}
              <span className="score" aria-label={`Vote score ${entry.score}`}>{entry.score}</span>
              {active && room.permissions.canVote && <button disabled={busy} aria-label={`Downvote ${entry.title}`} aria-pressed={entry.myVote === -1} onClick={() => void vote(entry, -1)}><ArrowDown weight="bold" /></button>}
            </div>
          </li>)}
        </ol>}
      </section>
    </div>
    {suggesting && <Sheet label="Suggest a song" close={() => { setSuggesting(false); setSearch(''); setMatches([]); setCatalogError(''); }} className="header-sheet suggest-sheet">
      <header><MusicNote weight="fill" size={22} /><h2>Suggest a song</h2><button className="icon-button" aria-label="Close suggestions" onClick={() => { setSuggesting(false); setSearch(''); setMatches([]); setCatalogError(''); }}><X weight="bold" /></button></header>
      <label className="search"><MagnifyingGlass weight="bold" /><input type="search" aria-label="Search songs" placeholder="Search songs" maxLength={100} value={search} onChange={event => { setSearch(event.target.value); setMatches([]); setCatalogError(''); }} /></label>
      {catalogError && <p role="alert">{catalogError}</p>}
      <ul>{matches.map(song => <li key={song.id}><div><strong>{song.title}</strong><small>{song.artist}</small></div><button className="ghost" disabled={busy || featured?.songId === song.id || queue.items.some(entry => entry.songId === song.id)} onClick={() => void mutate(async () => {
        await updateRoomQueue(service.request, queue, createOperationId(), { type: 'suggest', songId: song.id });
        setSuggesting(false); setSearch(''); setMatches([]);
      })}>Suggest</button></li>)}</ul>
    </Sheet>}
  </>;
}

export default function App() {
  const { account, loading, error } = useSyncExternalStore(session.subscribe, session.getSnapshot, session.getSnapshot);
  useEffect(() => { void session.initialize(); }, []);
  if (loading) return <main className="empty"><Brand /><p>Loading Cuevo…</p></main>;
  if (error) return <main className="empty"><p role="alert">{error}</p><button onClick={() => void session.initialize()}>Retry</button></main>;
  return account ? <Workspace key={account.id} account={account} /> : <Login />;
}
