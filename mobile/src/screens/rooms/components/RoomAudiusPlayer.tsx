import { useEvent, useEventListener } from 'expo';
import { useVideoPlayer } from 'expo-video';
import { useEffect, useRef } from 'react';
import type { RoomRequest } from '../../../api/roomLifecycle';
import { loadAudiusStream, type PlaybackAction, type RoomPlayback } from '../../../api/serverRoomPlayback';

export type RoomAudiusPlayerProps = {
  request: RoomRequest;
  songId: string;
  snapshot: RoomPlayback & { currentEntryId: string; transitionId: string };
  seek?: { transitionId: string; seconds: number };
  onEvent: (snapshot: RoomPlayback, action: PlaybackAction) => void;
  onProgress: (transitionId: string, seconds: number) => void;
};

export default function RoomAudiusPlayer({ request, songId, snapshot, seek, onEvent, onProgress }: RoomAudiusPlayerProps) {
  const player = useVideoPlayer(null, instance => { instance.timeUpdateEventInterval = 0.5; });
  const { status } = useEvent(player, 'statusChange', { status: player.status });
  const { currentEntryId, transitionId } = snapshot;
  const initialPosition = useRef(snapshot.positionMs / 1000);
  const started = useRef(false);
  const playRequested = useRef(false);
  const terminal = useRef(false);
  const latest = useRef({ snapshot, onEvent });
  useEffect(() => { latest.current = { snapshot, onEvent }; }, [snapshot, onEvent]);

  useEffect(() => {
    let mounted = true;
    const failStart = () => {
      if (!mounted || terminal.current) return;
      terminal.current = true;
      player.pause();
      latest.current.onEvent(latest.current.snapshot, { type: 'failed', entryId: currentEntryId, transitionId });
    };
    const timeout = setTimeout(() => { if (!started.current) failStart(); }, 20000);
    void loadAudiusStream(request, songId)
      .then(uri => {
        if (mounted && !terminal.current) return player.replaceAsync({ uri, contentType: 'progressive' });
      })
      .catch(failStart);
    return () => { mounted = false; clearTimeout(timeout); };
  }, [currentEntryId, player, request, songId, transitionId]);

  useEffect(() => {
    if (status !== 'readyToPlay' || playRequested.current || terminal.current) return;
    playRequested.current = true;
    if (initialPosition.current > 0) player.seekBy(initialPosition.current - player.currentTime);
    player.play();
  }, [player, status]);

  useEffect(() => {
    if (seek?.transitionId === transitionId && playRequested.current && !terminal.current) {
      player.seekBy(seek.seconds - player.currentTime);
    }
  }, [player, seek, transitionId]);

  useEventListener(player, 'playingChange', ({ isPlaying }) => {
    if (!isPlaying || started.current || terminal.current) return;
    started.current = true;
    if (snapshot.status === 'starting') onEvent(snapshot, { type: 'started', entryId: currentEntryId, transitionId });
  });
  useEventListener(player, 'timeUpdate', ({ currentTime }) => onProgress(transitionId, currentTime));
  useEventListener(player, 'playToEnd', () => {
    if (!started.current || terminal.current) return;
    terminal.current = true;
    onEvent(snapshot, { type: 'complete', entryId: currentEntryId, transitionId });
  });
  useEventListener(player, 'statusChange', event => {
    if (event.status !== 'error' || terminal.current) return;
    terminal.current = true;
    player.pause();
    onEvent(snapshot, { type: 'failed', entryId: currentEntryId, transitionId });
  });

  return null;
}
