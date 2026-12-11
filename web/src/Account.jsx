import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Bell, Gear, Moon, Question, SignOut, Sun, UserCircle, X } from '@phosphor-icons/react';
import { notificationSummary } from '../../mobile/src/api/notifications';
import { session } from './api';
import { AccountBadges } from './Plus';
import mascot from '../../mobile/assets/avatars/cuevo-mascot.png';

export function Sheet({ label, close, children, className = '' }) {
  const dialog = useRef(null);
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);
  return <dialog ref={dialog} className={`app-sheet ${className}`} aria-label={label}
    onCancel={event => { event.preventDefault(); close(); }}
    onClick={event => {
      if (event.target !== dialog.current) return;
      const box = dialog.current.getBoundingClientRect();
      if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) close();
    }}>
    {children}
  </dialog>;
}

export function AccountMenu({ close, dark, toggleTheme, logOut }) {
  const links = [
    ['Profile', '/profile', UserCircle],
    ['Settings', '/settings', Gear],
  ];
  return <Sheet label="Account menu" close={close} className="account-menu">
    <div className="account-menu-content">
      {links.map(([label, href, Icon]) => <Link key={href} href={href} onClick={close}><Icon weight="fill" size={20} /> {label}</Link>)}
      <button onClick={toggleTheme}>{dark ? <Sun weight="fill" size={20} /> : <Moon weight="fill" size={20} />} Switch to {dark ? 'light' : 'dark'} mode</button>
      <Link href="/help" onClick={close}><Question weight="fill" size={20} /> Help &amp; about</Link>
      <hr />
      <button className="danger" onClick={() => { close(); void logOut(); }}><SignOut weight="fill" size={20} /> Log out</button>
    </div>
  </Sheet>;
}

export function Notifications({ service, close, updateCount, onFriendshipChanged, refreshVersion }) {
  const [items, setItems] = useState([]);
  const [cursor, setCursor] = useState();
  const [status, setStatus] = useState('Loading notifications…');
  const [incoming, setIncoming] = useState([]);
  const [roomInvites, setRoomInvites] = useState([]);
  const [playlistInvites, setPlaylistInvites] = useState([]);
  const [busy, setBusy] = useState(false);
  const [responses, setResponses] = useState({});
  const pending = useRef(false);
  async function load(next) {
    try {
      const data = await service.notifications.list(next);
      setItems(current => next ? [...current, ...data.items] : data.items);
      setCursor(data.nextCursor);
      setStatus('');
      const [count, friends, rooms, playlists] = await Promise.allSettled([
        service.notifications.count(), service.profiles.list('incoming'), service.rooms.invitations(), service.playlists.invitations(),
      ]);
      if (count.status === 'fulfilled') updateCount(count.value);
      setIncoming(friends.status === 'fulfilled' ? friends.value : []);
      setRoomInvites(rooms.status === 'fulfilled' ? rooms.value : []);
      setPlaylistInvites(playlists.status === 'fulfilled' ? playlists.value : []);
      if ([count, friends, rooms, playlists].some(result => result.status === 'rejected')) setStatus('Some notification actions could not be checked. Reopen notifications to retry.');
    } catch (cause) { setStatus(cause.message); }
  }
  useEffect(() => { void load(); }, [service, refreshVersion]);
  async function mark(id) {
    try {
      if (id) await service.notifications.read(id);
      else await service.notifications.readAll();
      await load();
    } catch (cause) { setStatus(cause.message); }
  }
  async function respond(item, action) {
    if (pending.current || !item.destination) return;
    pending.current = true; setBusy(true); setStatus('');
    try {
      if (item.kind === 'friend_request' && item.destination.type === 'profile') {
        const fresh = (await service.profiles.list('incoming')).find(request => request.id === item.action?.id && request.accountId === item.destination.id);
        if (!fresh) throw new Error('This friend request is no longer pending.');
        await service.profiles.respond(fresh, action);
        onFriendshipChanged();
      } else if (item.kind === 'room_invitation' && item.destination.type === 'room') {
        const fresh = (await service.rooms.invitations()).find(invite => invite.id === item.action?.id && invite.roomId === item.destination.id && invite.status === 'pending');
        if (!fresh) throw new Error('This room invitation is no longer pending.');
        await service.rooms.respond(fresh, action === 'accept' ? 'accepted' : 'declined');
      } else if (item.kind === 'playlist_invitation' && item.destination.type === 'playlist') {
        const fresh = (await service.playlists.invitations()).find(invite => invite.id === item.action?.id && invite.playlistId === item.destination.id && invite.status === 'pending');
        if (!fresh) throw new Error('This playlist invitation is no longer pending.');
        await service.playlists.respond(fresh, action === 'accept' ? 'accepted' : 'declined');
      } else return;
      setResponses(current => ({ ...current, [item.id]: action === 'accept' ? 'Accepted' : 'Declined' }));
      if (!item.readAt) await service.notifications.read(item.id);
      await load();
    } catch (cause) { await load(); setStatus(cause.message || 'Could not respond to this request.'); }
    finally { pending.current = false; setBusy(false); }
  }
  return <Sheet label="Notifications" close={close} className="header-sheet notification-sheet">
    <header><Bell weight="fill" size={22} /><h2>Notifications</h2><button className="icon-button" onClick={close} aria-label="Close notifications"><X weight="bold" /></button></header>
    {status && <p role="status">{status}</p>}
    {!status && !items.length && <p>You’re all caught up.</p>}
    {items.some(item => !item.readAt) && <button className="ghost" onClick={() => void mark()}>Mark all as read</button>}
    <ul>{items.map(item => {
      const destination = item.destination;
      const href = item.kind === 'room_invitation' ? '/rooms' : item.kind === 'playlist_invitation' ? '/playlists' : destination ? `/${destination.type}/${destination.id}` : '';
      const actionable = !responses[item.id] && item.action?.status === 'pending' && ((item.kind === 'friend_request' && destination?.type === 'profile' && incoming.some(request => request.id === item.action.id && request.accountId === destination.id))
        || (item.kind === 'room_invitation' && destination?.type === 'room' && roomInvites.some(invite => invite.id === item.action.id && invite.roomId === destination.id && invite.status === 'pending'))
        || (item.kind === 'playlist_invitation' && destination?.type === 'playlist' && playlistInvites.some(invite => invite.id === item.action.id && invite.playlistId === destination.id && invite.status === 'pending')));
      return <li key={item.id} className={item.readAt ? '' : 'notification-unread'}><span className="notification-avatar" aria-hidden="true">{(item.actor?.displayName || item.actor?.username || '?').charAt(0)}</span><div className="notification-copy"><strong>{notificationSummary(item)}</strong><small>{new Date(item.createdAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</small>
        {actionable && <span className="notification-actions"><button className="notification-accept" disabled={busy} onClick={() => void respond(item, 'accept')}>Accept</button><button className="notification-decline" disabled={busy} onClick={() => void respond(item, 'decline')} aria-label={`Decline request from ${item.actor?.displayName || item.actor?.username || 'this person'}`}><X weight="bold" size={16} /></button></span>}
        {(responses[item.id] || (item.action?.status !== 'pending' && item.action?.status)) && <span className="notification-response">{responses[item.id] || item.action.status.charAt(0).toUpperCase() + item.action.status.slice(1)}</span>}</div>
        {href ? <Link className="ghost" href={href} onClick={() => { if (!item.readAt) void mark(item.id); close(); }}>Open</Link>
          : !item.readAt && <button className="ghost" onClick={() => void mark(item.id)}>Mark read</button>}
      </li>;
    })}</ul>
    {cursor && <button className="ghost" onClick={() => void load(cursor)}>Load more</button>}
  </Sheet>;
}

export function Profile({ service, profile, profileState, setupComplete, reload }) {
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  async function save(event) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setStatus('');
    try {
      const photo = fields.get('avatar');
      if (photo?.size > 2 * 1024 * 1024) throw new Error('Choose a photo smaller than 2 MB.');
      if (photo?.size && !['image/jpeg', 'image/png', 'image/webp'].includes(photo.type)) throw new Error('Choose a JPEG, PNG or WebP photo.');
      await service.profiles.updateProfile(Object.fromEntries(['displayName','username','bio','location'].map(name => [name, String(fields.get(name))])));
      const genres = [...new Set(String(fields.get('genres')).split(',').map(item => item.trim()).filter(Boolean))];
      if (genres.join(',') !== (profile?.genres ?? []).join(',')) await service.profiles.preferences(genres);
      if (photo?.size) {
        const encoded = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result).split(',')[1]);
          reader.onerror = reject;
          reader.readAsDataURL(photo);
        });
        await service.profiles.avatar(encoded, photo.type);
      } else if (fields.has('removePhoto')) await service.profiles.avatar(null);
      if (!setupComplete) await session.completeProfile();
      setStatus('Profile saved.');
    } catch (cause) { setStatus(cause.message || 'Could not save the profile.'); }
    finally { await reload(); setBusy(false); }
  }
  return <section className="utility-page"><h1>Profile</h1>{profileState === 'ready' && <AccountBadges verified plusActive={profile?.isPlus} />}
    {profileState === 'loading' ? <p role="status">Loading profile…</p> : profileState === 'error' ? <><p>Profile unavailable.</p><button className="ghost" onClick={() => void reload()}>Reload profile</button></> : <form className="utility-card" onSubmit={save} key={profile?.username ?? 'setup'}>
      {profileState === 'missing' && <h2>Set up your profile</h2>}
      <img className="profile-photo" src={profile?.avatarUri || mascot.src} alt="" />
      <label>Profile photo<input name="avatar" type="file" accept="image/jpeg,image/png,image/webp" /></label>
      {profile?.avatarUri && <label className="check-row"><input type="checkbox" name="removePhoto" /> Remove photo</label>}
      <label>Display name<input name="displayName" defaultValue={profile?.displayName} maxLength={40} required /></label>
      <label>Username<input name="username" defaultValue={profile?.username} minLength={3} maxLength={30} pattern="[A-Za-z0-9_]+" required /></label>
      <label>Bio<textarea name="bio" defaultValue={profile?.bio} maxLength={500} /></label>
      <label>Location<input name="location" defaultValue={profile?.location} maxLength={100} /></label>
      <label>Music preferences<input name="genres" defaultValue={profile?.genres.join(', ')} placeholder="Separate genres with commas" /></label>
      <button className="primary" disabled={busy}>{busy ? 'Saving…' : profileState === 'missing' ? 'Create profile' : 'Save profile'}</button>
      {status && <p role="status">{status}</p>}
    </form>}
  </section>;
}

export function Settings({ service, profile, reload }) {
  const [privacyStatus, setPrivacyStatus] = useState('');
  const [passwordStatus, setPasswordStatus] = useState('');
  const [busy, setBusy] = useState(false);
  async function savePrivacy(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    try { await service.profiles.privacy(new FormData(event.currentTarget).get('privacy')); await reload(); setPrivacyStatus('Privacy preferences saved.'); }
    catch (cause) { setPrivacyStatus(cause.message); }
    finally { setBusy(false); }
  }
  async function changePassword(event) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    if (fields.get('next') !== fields.get('confirm')) { setPasswordStatus('New passwords do not match.'); return; }
    setBusy(true);
    try { await session.changePassword(fields.get('current'), fields.get('next')); form.reset(); setPasswordStatus('Password changed.'); }
    catch (cause) { setPasswordStatus(cause.message); }
    finally { setBusy(false); }
  }
  return <section className="utility-page"><h1>Settings</h1>
    <Link className="utility-card" href="/profile"><strong>Edit profile</strong><small>Name, photo, bio and music preferences</small></Link>
    <form className="utility-card" onSubmit={changePassword}><h2>Change password</h2>
      <label>Current password<input name="current" type="password" autoComplete="current-password" required /></label>
      <label>New password<input name="next" type="password" autoComplete="new-password" minLength={8} required /></label>
      <label>Confirm new password<input name="confirm" type="password" autoComplete="new-password" minLength={8} required /></label>
      <button className="primary" disabled={busy}>Change password</button>{passwordStatus && <p role="status">{passwordStatus}</p>}
    </form>
    {profile && <form className="utility-card" onSubmit={savePrivacy}><h2>Profile visibility</h2>
      <p>Choose who sees your bio, location, music preferences and photo.</p>
      <label>Visibility<select key={profile.privacy} name="privacy" defaultValue={profile?.privacy}><option value="public">Everyone</option><option value="friends">Friends</option><option value="private">Only you</option></select></label>
      <button className="primary" disabled={busy}>Save privacy</button>{privacyStatus && <p role="status">{privacyStatus}</p>}
    </form>}
  </section>;
}

const help = [
  ['About Cuevo', 'Choose what plays next and build playlists together. Cuevo combines cue, queue and vote.'],
  ['Join a room', 'Browse Rooms to open a public room, then choose Join room.'],
  ['Suggest and vote', 'Vote once per queued song. You can change or withdraw your vote. Higher scores move songs earlier.'],
  ['Host controls', 'The host controls playback. Participant devices show the current track and queue.'],
  ['Ended rooms', 'Ended rooms remain viewable to people who have access.'],
  ['Collaborative playlists', 'Open a playlist to see its songs. When you have permission, add, remove or reorder tracks.'],
  ['Account and privacy', 'Open Settings to edit your profile, change your password or choose who sees your profile information.'],
];

export function Help() {
  return <section className="utility-page"><h1>Help &amp; about</h1>{help.map(([title, body]) => <section className="utility-card" key={title}><h2>{title}</h2><p>{body}</p></section>)}</section>;
}
