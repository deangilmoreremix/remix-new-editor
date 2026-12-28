import { useRef, useCallback, useState, useEffect } from 'react';
import { PlaybackEngine, playbackStopTime, type ActiveClipEntry, type PlaybackProxyMode } from '@cinegen/lib/editor/playback-engine';
import type { Timeline } from '@cinegen/types/timeline';
import type { Asset } from '@cinegen/types/project';

interface UsePlaybackEngineOptions {
  initialProxyMode?: PlaybackProxyMode;
  onProxyFallbackRequest?: (assetIds: string[]) => void;
  /** [remix] Where playback stops (the end the viewer shows); omit for the padded stop. */
  playbackEnd?: number | null;
}

export function usePlaybackEngine(timeline: Timeline, assets: Asset[], options: UsePlaybackEngineOptions = {}) {
  const onProxyFallbackRequestRef = useRef<((assetIds: string[]) => void) | undefined>(options.onProxyFallbackRequest);
  const engineRef = useRef<PlaybackEngine | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [activeClips, setActiveClips] = useState<ActiveClipEntry[]>([]);
  const [proxyMode, setProxyModeState] = useState<PlaybackProxyMode>(options.initialProxyMode ?? 'off');

  useEffect(() => {
    onProxyFallbackRequestRef.current = options.onProxyFallbackRequest;
  }, [options.onProxyFallbackRequest]);

  if (!engineRef.current) {
    engineRef.current = new PlaybackEngine({
      onTimeUpdate: setCurrentTime,
      onPlay: () => setIsPlaying(true),
      onPause: () => setIsPlaying(false),
      onActiveClipsChange: setActiveClips,
      onProxyFallbackRequest: (assetIds) => onProxyFallbackRequestRef.current?.(assetIds),
    });
    engineRef.current.setProxyMode(options.initialProxyMode ?? 'off');
  }

  const engine = engineRef.current;

  useEffect(() => { engine.setTimeline(timeline); }, [engine, timeline]);
  const playbackEnd = options.playbackEnd ?? null;
  useEffect(() => { engine.setPlaybackEnd(playbackEnd); }, [engine, playbackEnd]);
  useEffect(() => { engine.setAssets(assets); }, [engine, assets]);
  useEffect(() => { return () => { engine.destroy(); }; }, [engine]);

  const play = useCallback(() => engine.play(), [engine]);
  const pause = useCallback(() => engine.pause(), [engine]);
  const togglePlayPause = useCallback(() => {
    if (engine.isPlaying) engine.pause();
    else {
      const maxPlayback = playbackStopTime(timeline.duration || 0, engine.playbackEnd);
      if (engine.currentTime >= maxPlayback - 0.05) engine.seek(0);
      engine.play();
    }
  }, [engine, timeline.duration]);
  const seek = useCallback((time: number) => engine.seek(time), [engine]);
  const handleSystemWake = useCallback(() => engine.handleSystemWake(), [engine]);
  const setSpeed = useCallback((rate: number) => engine.setSpeed(rate), [engine]);
  const toggleLoop = useCallback(() => engine.toggleLoop(), [engine]);
  const setProxyMode = useCallback((mode: PlaybackProxyMode) => {
    setProxyModeState(mode);
    engine.setProxyMode(mode);
  }, [engine]);
  const setMetadataPreloadEnabled = useCallback((enabled: boolean) => {
    engine.setMetadataPreloadEnabled(enabled);
  }, [engine]);
  const setVideoContainer = useCallback(
    (el: HTMLDivElement | null) => engine.setVideoContainer(el),
    [engine],
  );

  return {
    currentTime, isPlaying, activeClips, proxyMode,
    play, pause, togglePlayPause, seek, setSpeed, toggleLoop,
    setVideoContainer, setProxyMode, setMetadataPreloadEnabled, handleSystemWake, engine,
  };
}
