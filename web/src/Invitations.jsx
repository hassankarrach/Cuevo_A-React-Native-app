import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import { EnvelopeSimple, UserPlus, X } from '@phosphor-icons/react';
import { Sheet } from './Account';

export function InvitationInbox({ kind, service, version, onChanged }) {
  const router = useRouter();
  const api = kind === 'room' ? service.rooms : service.playlists;
  const [items, setItems] = useState([]);
  const [names, setNames] = useState({});
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');
  const pending = useRef(false);
  const load = useCallback(async () => {
    try {
      const next = (await api.invitations()).filter(item => item.status === 'pending');
      setItems(next);
      setError('');
      const ids = [...new Set(next.map(item => item.inviterAccountId))];
      const values = await Promise.all(ids.map(async id => [id, await service.person(id).catch(() => '')]));
      setNames(Object.fromEntries(values));
    } catch (cause) { setError(cause.message || 'Could not load invitations.'); }
  }, [api, service]);
  useEffect(() => { void load(); }, [load, version]);

  async function respond(invitation, response) {
    if (pending.current) return;
    pending.current = true; setBusyId(invitation.id); setError('');
    try {
      const fresh = (await api.invitations()).find(item => item.id === invitation.id && item.status === 'pending');
      if (!fresh) throw new Error('This invitation is no longer pending.');
      await api.respond(fresh, response);
      await load();
      onChanged();
      if (kind === 'room' && response === 'accepted') await router.push(`/room/${fresh.roomId}`);
    } catch (cause) { await load(); setError(cause.message || 'Could not respond to the invitation.'); }
    finally { pending.current = false; setBusyId(''); }
  }

  if (!items.length && !error) return null;
  return <section className="invitation-inbox" aria-label={`${kind === 'room' ? 'Room' : 'Playlist'} invitations`}>
    {error && <p role="alert">{error} <button className="text-button" onClick={() => void load()}>Retry</button></p>}
    {items.map(item => <div className="invitation-row" key={item.id}>
      <EnvelopeSimple weight="fill" size={21} aria-hidden="true" />
      <span><strong>{kind === 'room' ? 'Room' : 'Playlist'} invitation</strong><small>From {names[item.inviterAccountId] || 'a member'}</small></span>
      <button className="primary" disabled={!!busyId} onClick={() => void respond(item, 'accepted')}>Accept</button>
      <button className="ghost" disabled={!!busyId} onClick={() => void respond(item, 'declined')}>Decline</button>
    </div>)}
  </section>;
}

export function InvitePeople({ kind, snapshot, service, onChanged }) {
  const api = kind === 'room' ? service.rooms : service.playlists;
  const [open, setOpen] = useState(false);
  const [friends, setFriends] = useState([]);
  const [outgoing, setOutgoing] = useState([]);
  const [otherNames, setOtherNames] = useState({});
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState('');
  const pending = useRef(false);
  const memberIds = kind === 'room' ? snapshot.participants.map(item => item.accountId) : [snapshot.ownerAccountId, ...snapshot.collaboratorIds];
  const load = async () => {
    setLoading(true);
    try {
      const [people, sent] = await Promise.all([service.profiles.list('friends'), api.outgoing(snapshot.id)]);
      setFriends(people); setOutgoing(sent); setError('');
      const otherIds = sent.map(item => item.inviteeAccountId).filter(id => !people.some(person => person.accountId === id));
      const other = await Promise.all(otherIds.map(async id => [id, await service.person(id).catch(() => '')]));
      setOtherNames(Object.fromEntries(other));
    } catch (cause) { setError(cause.message || 'Could not load friends and invitations.'); }
    finally { setLoading(false); }
  };
  async function change(person, invitation) {
    if (pending.current) return;
    pending.current = true; setBusyId(person.accountId); setError('');
    try {
      const current = await api.get(snapshot.id);
      if (invitation) {
        const fresh = (await api.outgoing(snapshot.id)).find(item => item.id === invitation.id && item.inviteeAccountId === person.accountId);
        if (!fresh) throw new Error('This invitation is no longer pending.');
        await api.revoke(current, fresh.id);
      } else {
        if (kind === 'room' ? current.participants.some(item => item.accountId === person.accountId) : current.collaboratorIds.includes(person.accountId)) throw new Error('This person already has access.');
        await api.invite(current, person.accountId);
      }
      await load();
      await onChanged();
    } catch (cause) { await load(); setError(cause.message || 'Could not update the invitation.'); }
    finally { pending.current = false; setBusyId(''); }
  }
  return <>
    <button className="ghost invite-trigger" onClick={() => { setOpen(true); void load(); }}><UserPlus weight="fill" size={18} /> Invite people</button>
    {open && <Sheet label={`Invite people to ${kind}`} close={() => { if (!pending.current) setOpen(false); }} className="header-sheet invite-sheet">
      <header><UserPlus weight="fill" size={22} /><h2>Invite people</h2><button className="icon-button" disabled={!!busyId} onClick={() => setOpen(false)} aria-label="Close invitations"><X weight="bold" /></button></header>
      <p>Invite a friend to this {kind}.</p>
      {error && <p role="alert">{error} <button className="text-button" onClick={() => void load()}>Retry</button></p>}
      {loading && <p role="status">Loading friends…</p>}
      {!loading && !friends.length && <p>No friends available to invite.</p>}
      <ul>{friends.map(person => {
        const sent = outgoing.find(item => item.inviteeAccountId === person.accountId);
        const member = memberIds.includes(person.accountId);
        return <li key={person.accountId} className="invite-person"><span className="avatar">{(person.displayName || person.username || '?')[0].toUpperCase()}</span><strong>{person.displayName || person.username || 'Friend'}</strong>
          {member ? <small>Member</small> : <button className="ghost" disabled={!!busyId || loading} onClick={() => void change(person, sent)}>{busyId === person.accountId ? 'Saving…' : sent ? 'Revoke' : 'Invite'}</button>}
        </li>;
      })}</ul>
      {outgoing.filter(item => !friends.some(person => person.accountId === item.inviteeAccountId)).map(item => <div key={item.id} className="invite-person invite-other"><span className="avatar">{(otherNames[item.inviteeAccountId] || '?')[0].toUpperCase()}</span><strong>{otherNames[item.inviteeAccountId] || 'Invited member'}</strong><button className="ghost" disabled={!!busyId || loading} onClick={() => void change({ accountId: item.inviteeAccountId }, item)}>Revoke</button></div>)}
    </Sheet>}
  </>;
}
