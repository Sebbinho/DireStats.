import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

const INTRO_FADE_MS = 500;
const MIN_INTRO_MS = 1200;
const VIDEO_FALLBACK_MS = 12000;

interface LogoIntroProps {
  isLoading: boolean;
}

export function LogoIntro({ isLoading }: LogoIntroProps) {
  const [isVisible, setIsVisible] = useState(true);
  const [isFading, setIsFading] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [videoFailed, setVideoFailed] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fadeStartedRef = useRef(false);
  const startedAtRef = useRef(0);
  const timerRef = useRef<number | null>(null);

  const completeIntro = useCallback(() => {
    if (fadeStartedRef.current) return;
    fadeStartedRef.current = true;
    setIsFading(true);
    timerRef.current = window.setTimeout(() => setIsVisible(false), INTRO_FADE_MS);
  }, []);

  useEffect(() => {
    startedAtRef.current = Date.now();
    const fallbackTimer = window.setTimeout(() => setVideoFailed(true), VIDEO_FALLBACK_MS);
    const video = videoRef.current;
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches && video) {
      void video.play().then(() => setIsPlaying(true)).catch(error => {
        console.info('Riproduzione automatica non disponibile; uso il logo di caricamento.', error);
        setVideoFailed(true);
      });
    }

    return () => {
      window.clearTimeout(fallbackTimer);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!videoFailed || isLoading) return;
    const remainingIntroTime = Math.max(0, MIN_INTRO_MS - (Date.now() - startedAtRef.current));
    const timeout = window.setTimeout(completeIntro, remainingIntroTime);
    return () => window.clearTimeout(timeout);
  }, [completeIntro, isLoading, videoFailed]);

  if (!isVisible) return null;

  return createPortal(
    <div className="direstats-logo-intro" data-fading={isFading} aria-hidden="true">
      <img
        className="direstats-logo-intro-image"
        src="/direstats-icon.webp"
        alt=""
        data-hidden={isPlaying}
      />
      <video
        ref={videoRef}
        className="direstats-logo-intro-video"
        playsInline
        muted
        loop={isLoading}
        preload="auto"
        controls={false}
        data-playing={isPlaying}
        onPlaying={() => setIsPlaying(true)}
        onEnded={() => {
          setIsPlaying(false);
          if (!isLoading) completeIntro();
        }}
        onError={() => {
          console.error('Il video introduttivo DireStats non è disponibile o non è supportato.');
          setVideoFailed(true);
        }}
      >
        <source src="/DireStats-Logo-Video.mp4" type="video/mp4" />
      </video>
      <span className="direstats-logo-intro-loader" data-hidden={isPlaying} />
    </div>,
    document.body
  );
}
