import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, CheckCircle, MapPin, UserMinus, UserPlus, Users, XCircle } from '@phosphor-icons/react';
import { AccountBadges } from './Plus';

const statuses = { friends: 'Friends', incoming_pending: 'Friend request received', outgoing_pending: 'Request sent' };

export default function PublicProfile({ id, service, query, friendshipVersion = 0 }) {
  const api = service.profiles;
  const [profile, setProfile] = useState(null);
  const [request, setRequest] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const generation = useRef(0);
  const active = useRef(false);
  const pending = useRef(false);

  const load = useCallback(async () => {
    const current = ++generation.current;
    setError('');
    try {
      const person = await api.profile(id);
      let item;
      if (person.relationshipStatus === 'incoming_pending' || person.relationshipStatus === 'outgoing_pending') {
        const kind = person.relationshipStatus === 'incoming_pending' ? 'incoming' : 'outgoing';
        item = (await api.list(kind)).find(entry => entry.accountId === id);
        if (!item) throw new Error('The friend request changed. Reload this profile.');
      }
      if (active.current && current === generation.current) { setRequest(item); setProfile(person); }
    } catch (cause) {
      if (active.current && current === generation.current) setError(cause.message);
    }
  }, [api, id]);

  useEffect(() => {
    active.current = true;
    void load();
    return () => { active.current = false; generation.current++; };
  }, [load, friendshipVersion]);

  async function change(action) {
    if (pending.current) return;
    pending.current = true;
    generation.current++;
    setProfile(null);
    setNotice('');
    try {
      const current = await api.profile(id, false);
      if (action === 'send') {
        if (current.relationshipStatus !== 'none' || !current.permissions.canRequestFriendship) throw new Error('This friendship changed. Review the current profile.');
        await api.send(id);
      } else if (action === 'remove') {
        if (current.relationshipStatus !== 'friends' || !current.permissions.canRemoveFriend) throw new Error('This friendship changed. Review the current profile.');
        await api.remove(id);
      } else {
        const expected = action === 'cancel' ? 'outgoing_pending' : 'incoming_pending';
        if (current.relationshipStatus !== expected) throw new Error('This friend request is no longer pending.');
        const kind = action === 'cancel' ? 'outgoing' : 'incoming';
        const fresh = (await api.list(kind)).find(item => item.accountId === id);
        if (!fresh || (request && fresh.id !== request.id)) throw new Error('This friend request changed. Review the current profile.');
        await api.respond(fresh, action);
      }
    } catch (cause) {
      if (active.current) setNotice(cause.message);
    } finally {
      if (active.current) await load();
      pending.current = false;
    }
  }

  const status = profile?.relationshipStatus;
  const canAct = profile && ({ none: profile.permissions.canRequestFriendship, friends: profile.permissions.canRemoveFriend,
    incoming_pending: !!request && profile.permissions.canRespondToFriendRequest, outgoing_pending: !!request })[status];
  return <section className="public-profile">
    <header className="person-header"><Link aria-label="Back to search" href={{ pathname: '/search', query: query ? { q: query } : {} }}><ArrowLeft weight="bold" size={23} /></Link><h2>Profile</h2></header>
    {notice && <p role="alert">{notice}</p>}
    {error ? <p role="alert">{error} <button className="text-button" onClick={load}>Try again</button></p> : !profile ? <p role="status">Loading profile…</p> : <>
      <div className="person-cover" aria-hidden="true" />
      <div className="person-identity">
        <div className="person-photo">{profile.avatarUri ? <img src={profile.avatarUri} alt="" /> : profile.displayName.charAt(0)}</div>
        <div className="person-name"><div><h1>{profile.displayName}</h1><AccountBadges verified plusActive={profile.isPlus} />
          <span className="person-actions">
            {status === 'none' && <button className="person-friend" aria-label="Send friend request" title="Send friend request" disabled={!canAct} onClick={() => void change('send')}><UserPlus size={21} weight="fill" /></button>}
            {status === 'outgoing_pending' && <button className="person-friend" data-pending="true" aria-label="Cancel friend request" title="Cancel friend request" disabled={!canAct} onClick={() => void change('cancel')}><UserMinus size={21} weight="fill" /></button>}
            {status === 'incoming_pending' && <><button className="person-friend" aria-label="Accept friend request" title="Accept friend request" disabled={!canAct} onClick={() => void change('accept')}><CheckCircle size={22} weight="fill" /></button><button className="person-friend" data-pending="true" aria-label="Decline friend request" title="Decline friend request" disabled={!canAct} onClick={() => void change('decline')}><XCircle size={22} weight="fill" /></button></>}
            {status === 'friends' && <button className="person-friend" data-pending="true" aria-label="Remove friend" title="Remove friend" disabled={!canAct} onClick={() => { if (window.confirm(`Remove ${profile.displayName} as a friend?`)) void change('remove'); }}><Users size={21} weight="fill" /></button>}
          </span>
        </div><small>@{profile.username}</small></div>
      </div>
      {profile.location && <p className="person-location"><MapPin size={16} weight="fill" />{profile.location}</p>}
      {statuses[status] && <p className="person-status" role="status">{statuses[status]}</p>}
      {profile.bio && <section className="person-detail"><h2>About</h2><p>{profile.bio}</p></section>}
      {profile.genres.length > 0 && <section className="person-detail"><h2>Music taste</h2><ul>{profile.genres.map(genre => <li key={genre}>{genre}</li>)}</ul></section>}
    </>}
  </section>;
}
