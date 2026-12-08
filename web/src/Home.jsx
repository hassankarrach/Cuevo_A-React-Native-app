import Link from 'next/link';
import { ArrowRight, Broadcast, LockSimple, MusicNote, Playlist, User } from '@phosphor-icons/react';
import { useSongDetails } from './songDetails';
import { PlusBanner } from './Plus';

function LoadState({ loading, error, empty, retry }) {
  if (loading) return <p className="list-state" role="status">Loading…</p>;
  if (error) return <div className="list-state" role="alert"><p>{error}</p><button className="ghost" onClick={retry}>Try again</button></div>;
  if (empty) return <p className="list-state">{empty}</p>;
  return null;
}

export function RoomsList({ items, loading, error, retry, preview = false, controls }) {
  return <section className="collection" aria-labelledby="rooms-heading">
    <div className="collection-heading">
      <h2 id="rooms-heading">Rooms</h2>
      {controls}
      {preview && <Link className="view-all" href="/rooms">View all <ArrowRight weight="bold" size={15} /></Link>}
    </div>
    <LoadState loading={loading} error={error} empty={!items.length && 'No rooms found.'} retry={retry} />
    <div className="room-grid">
      {items.map(room => <Link key={room.id} className="discovery-card" href={`/room/${room.id}`}>
        <div className="discovery-top"><MemberStack count={room.participantsCount} />{room.visibility === 'private' && <LockSimple weight="fill" size={17} aria-label="Private room" />}</div>
        <div className="discovery-title"><strong>{room.name}</strong></div>

        <small>{room.viewerRole === 'host' ? 'Hosted by you' : room.visibility === 'private' ? 'Private room' : 'Public room'}</small>
        <div className="discovery-vinyl" aria-hidden="true"><span /></div>

        <div className="discovery-footer"><span className="room-live"><Broadcast weight="fill" size={15} /> Live</span></div>
      </Link>)}
    </div>
  </section>;
}

export function PlaylistCover({ playlist, songs }) {
  const covers = playlist.entries.slice(0, 4).map(entry => songs[entry.songId]?.cover).filter(Boolean);
  return <span className={`playlist-cover${covers.length === 4 ? ' collage' : ''}`} aria-hidden="true">
    {covers.length ? covers.slice(0, covers.length === 4 ? 4 : 1).map((src, index) => <img key={index} src={src} alt="" loading="lazy" />) : <MusicNote weight="fill" size={26} />}
  </span>;
}

export function MemberStack({ count }) {
  return <span className="member-stack" aria-label={`${count} participants`}>
    {Array.from({ length: Math.min(count, 3) }, (_, index) => <span key={index}><User weight="fill" size={11} /></span>)}
    {count > 3 && <small>+{count - 3}</small>}
  </span>;
}

export function PlaylistsList({ items, accountId, service, loading, error, retry, preview = false, controls }) {
  const songs = useSongDetails(service, items.flatMap(playlist => playlist.entries.slice(0, 4).map(entry => entry.songId)));
  return <section className="collection" aria-labelledby="playlists-heading">
    <div className="collection-heading">
      <h2 id="playlists-heading">Playlists</h2>
      {controls}
      {preview && <Link className="view-all" href="/playlists">View all <ArrowRight weight="bold" size={15} /></Link>}
    </div>
    <LoadState loading={loading} error={error} empty={!items.length && 'No playlists found.'} retry={retry} />
    <div className="playlist-grid">
      {items.map(playlist => <Link key={playlist.id} className="playlist-card" href={`/playlist/${playlist.id}`}>
        <PlaylistCover playlist={playlist} songs={songs} />
        <span className="playlist-card-detail">
          <strong>{playlist.name}</strong>
          <small>{playlist.ownerAccountId === accountId ? 'By you · ' : ''}{playlist.entries.length} {playlist.entries.length === 1 ? 'track' : 'tracks'}</small>
          {playlist.collaboratorIds.length > 0 && <MemberStack count={playlist.collaboratorIds.length} />}
        </span>
        {playlist.visibility === 'private' && <LockSimple weight="fill" size={16} />}
      </Link>)}
    </div>
  </section>;
}

export function Home({ rooms, playlists, accountId, service }) {
  return <>
    <PlusBanner />
    <div className="home-collections">
    <RoomsList {...rooms} items={rooms.items.slice(0, 4)} preview />
    <PlaylistsList {...playlists} service={service} accountId={accountId} items={playlists.items.slice(0, 4)} preview />
    </div>
  </>;
}
