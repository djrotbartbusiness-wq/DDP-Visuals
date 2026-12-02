import { useEffect, useRef, useState } from 'react';
import {
  Pause,
  Play,
  Repeat,
  SkipBack,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useStudio } from '../store';
import { audioEngine } from '../engine/media';
import { formatTime } from '../storage';

export function Transport() {
  const playing = useStudio((s) => s.playing);
  const loop = useStudio((s) => s.loop);
  const hasAudio = useStudio((s) => s.hasAudio);
  const audioName = useStudio((s) => s.audioName);
  const duration = useStudio((s) => s.audioDuration);
  const setPlaying = useStudio((s) => s.setPlaying);
  const setLoop = useStudio((s) => s.setLoop);
  const [time, setTime] = useState(0);
  const [volume, setVolume] = useState(audioEngine.getVolume());
  const [muted, setMuted] = useState(false);
  const scrubRef = useRef(false);
  const rafRef = useRef(0);

  useEffect(() => {
    audioEngine.onState = () => {
      const t = audioEngine.getTime();
      setTime(t);
    };
    audioEngine.onEnded = () => {
      if (useStudio.getState().loop) {
        void audioEngine.seek(0).then(() => {
          void audioEngine.play(0);
          setPlaying(true);
        });
      } else {
        setPlaying(false);
        setTime(duration);
      }
    };
    return () => {
      audioEngine.onState = null;
      audioEngine.onEnded = null;
    };
  }, [duration, setPlaying]);

  useEffect(() => {
    const tick = () => {
      if (!scrubRef.current) {
        const t = audioEngine.hasAudio ? audioEngine.getTime() : performance.now() / 1000;
        setTime(t);
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, []);

  const total = hasAudio ? audioEngine.duration : 0;
  const localTime = hasAudio ? time : performance.now() / 1000;

  const toggle = async () => {
    if (!hasAudio) return;
    if (playing) {
      audioEngine.pause();
      setPlaying(false);
    } else {
      await audioEngine.play(Number.isFinite(localTime) && localTime < total ? localTime : 0);
      setPlaying(true);
    }
  };

  const seek = async (value: number) => {
    if (!hasAudio) return;
    setTime(value);
    await audioEngine.seek(value);
    if (playing) {
      await audioEngine.play(value);
    }
  };

  const changeVolume = (value: number) => {
    setVolume(value);
    setMuted(value === 0);
    audioEngine.setVolume(value);
  };

  return (
    <div className={`transport ${playing ? 'is-playing' : ''}`}>
      <div className="transport__left">
        <button
          className="icon-btn transport__skip"
          onClick={() => void seek(0)}
          disabled={!hasAudio}
          title="Back to start"
        >
          <SkipBack size={15} />
        </button>
        <button className="transport__play" onClick={() => void toggle()} disabled={!hasAudio}>
          {playing ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}
        </button>
        <button
          className={`icon-btn ${loop ? 'is-on' : ''}`}
          onClick={() => setLoop(!loop)}
          title="Loop"
        >
          <Repeat size={14} />
        </button>
      </div>

      <div className="transport__time">{formatTime(localTime)}</div>

      <div className="transport__scrub">
        <input
          type="range"
          min={0}
          max={Math.max(0.1, total)}
          step={0.01}
          value={Math.min(localTime, total || 0.1)}
          disabled={!hasAudio}
          onPointerDown={() => (scrubRef.current = true)}
          onPointerUp={() => (scrubRef.current = false)}
          onChange={(e) => void seek(Number(e.target.value))}
        />
        <div
          className="transport__fill"
          style={{ width: `${total ? Math.min(100, (localTime / total) * 100) : 0}%` }}
        />
      </div>

      <div className="transport__time transport__time--total">{formatTime(total)}</div>

      <div className="transport__track">
        {hasAudio ? (
          <>
            <span className="transport__dot" />
            <span className="transport__name" title={audioName}>
              {audioName}
            </span>
          </>
        ) : (
          <span className="transport__name transport__name--muted">No track — previewing synthetic beat</span>
        )}
      </div>

      <div className="transport__right">
        <button
          className="icon-btn"
          onClick={() => {
            const next = muted ? 0.9 : 0;
            changeVolume(next);
          }}
          title={muted ? 'Unmute' : 'Mute'}
        >
          {muted || volume === 0 ? <VolumeX size={14} /> : <Volume2 size={14} />}
        </button>
        <input
          className="range range--volume"
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={muted ? 0 : volume}
          onChange={(e) => changeVolume(Number(e.target.value))}
        />
      </div>
    </div>
  );
}
