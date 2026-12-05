import { useEffect, useRef, useState } from 'react';
import { loadAudiusStream } from '../../../api/serverRoomPlayback';
import PrimaryButton from '../../../components/PrimaryButton';
import type { RoomAudiusPlayerProps } from './RoomAudiusPlayer';

export default function RoomAudiusPlayer({ request, songId, snapshot, seek, onEvent, onProgress }: RoomAudiusPlayerProps) {
  const audio = useRef<HTMLAudioElement>(null);
  const started = useRef(false);
  const terminal = useRef(false);
  const initialPosition = useRef(snapshot.positionMs / 1000);
  const latest = useRef({ snapshot, onEvent });
  const [source, setSource] = useState<string>();
  const [needsGesture, setNeedsGesture] = useState(false);
  const { currentEntryId, transitionId } = snapshot;
  useEffect(() => { latest.current = { snapshot, onEvent }; }, [snapshot, onEvent]);

  useEffect(() => {
    let active = true;
    void loadAudiusStream(request, songId).then(uri => {
      if (active) setSource(uri);
    }).catch(() => {
      if (!active || terminal.current) return;
      terminal.current = true;
      latest.current.onEvent(latest.current.snapshot, { type: 'failed', entryId: currentEntryId, transitionId });
    });
    return () => { active = false; };
  }, [request, songId, currentEntryId, transitionId]);

  useEffect(() => {
    if (seek?.transitionId === transitionId && audio.current?.readyState) audio.current.currentTime = seek.seconds;
  }, [seek, transitionId]);

  function fail() {
    if (terminal.current) return;
    terminal.current = true;
    audio.current?.pause();
    onEvent(snapshot, { type: 'failed', entryId: currentEntryId, transitionId });
  }

  function play() {
    void audio.current?.play().catch(error => {
      if (error?.name === 'NotAllowedError') setNeedsGesture(true);
      else if (error?.name !== 'AbortError') fail();
    });
  }

  return <>
    {source && <audio ref={audio} src={source} preload="auto"
      onLoadedMetadata={event => {
        const { duration } = event.currentTarget;
        if (initialPosition.current > 0) event.currentTarget.currentTime = Number.isFinite(duration) ? Math.min(initialPosition.current, duration) : initialPosition.current;
        play();
      }}
      onPlaying={() => {
        setNeedsGesture(false);
        if (started.current || terminal.current) return;
        started.current = true;
        if (snapshot.status === 'starting') onEvent(snapshot, { type: 'started', entryId: currentEntryId, transitionId });
      }}
      onTimeUpdate={event => onProgress(transitionId, event.currentTarget.currentTime)}
      onEnded={() => {
        if (!started.current || terminal.current) return;
        terminal.current = true;
        onEvent(snapshot, { type: 'complete', entryId: currentEntryId, transitionId });
      }}
      onError={fail}
    />}
    {needsGesture && <PrimaryButton label="Start room audio" onPress={play} />}
  </>;
}
