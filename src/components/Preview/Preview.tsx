import { useRef, useEffect, useState, useCallback } from 'react';
import { useProjectStore } from '../../stores/useProjectStore';
import { useLanguage } from '../LanguageProvider';
import { convertFileSrc } from '@tauri-apps/api/core';

const formatTime = (seconds: number) => {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  const ms = Math.floor((seconds % 1) * 10);
  return `${m}:${s.toString().padStart(2, '0')}.${ms}`;
};

const Preview = () => {
  const { 
    activeClipId, 
    clips, 
    isPlaying, 
    setIsPlaying, 
    currentTime, 
    setCurrentTime,
    globalCurrentTime,
    setGlobalCurrentTime,
    totalDuration,
    getClipAtGlobalTime,
    getClipPosition,
    setActiveClip,
    globalVolume,
    getActualDuration
  } = useProjectStore();
  
  const activeClip = clips.find((c) => c.id === activeClipId);
  const videoRef = useRef<HTMLVideoElement>(null);
  const isSeeking = useRef(false);
  const { t } = useLanguage();
  
  const lastVideoTimeUpdate = useRef<number>(0);
  const isClipSwitching = useRef(false);
  const pendingPlay = useRef(false);
  const [currentPreviewClipIndex, setCurrentPreviewClipIndex] = useState<number>(0);
  const [videoSrc, setVideoSrc] = useState<string | null>(null);

  const getCurrentClip = useCallback(() => {
    if (clips.length === 0) return null;
    
    const clipInfo = getClipAtGlobalTime(globalCurrentTime);
    if (clipInfo) {
      return clipInfo;
    }
    
    if (activeClip) {
      const index = clips.findIndex(c => c.id === activeClipId);
      if (index >= 0) {
        const position = getClipPosition(index);
        if (position) {
          return {
            clip: activeClip,
            index,
            localTime: currentTime
          };
        }
      }
    }
    
    return null;
  }, [clips, globalCurrentTime, activeClip, activeClipId, currentTime, getClipAtGlobalTime, getClipPosition]);

  const playVideo = useCallback(() => {
    if (videoRef.current) {
      videoRef.current.play().catch((err) => {
        console.warn('Play failed:', err);
      });
    }
  }, []);

  const getVideoTimeForClip = useCallback((clip: typeof clips[0], localTime: number): number => {
    return clip.start + localTime * clip.playbackRate;
  }, []);

  const getLocalTimeFromVideo = useCallback((clip: typeof clips[0], videoTime: number): number => {
    return (videoTime - clip.start) / clip.playbackRate;
  }, []);

  const currentClipInfo = getCurrentClip();
  const playingClip = currentClipInfo?.clip || activeClip;

  useEffect(() => {
    if (!playingClip || !videoRef.current) return;

    const newSrc = convertFileSrc(playingClip.path);
    if (videoSrc !== newSrc) {
      console.log('Loading new video source:', playingClip.path);
      setVideoSrc(newSrc);
      videoRef.current.src = newSrc;
      videoRef.current.load();
      
      const handler = () => {
        if (videoRef.current) {
          const clipInfo = getCurrentClip();
          if (clipInfo) {
            const targetTime = getVideoTimeForClip(clipInfo.clip, clipInfo.localTime);
            videoRef.current.currentTime = targetTime;
          }
          if (isPlaying) {
            playVideo();
          }
          videoRef.current.removeEventListener('loadedmetadata', handler);
        }
      };
      videoRef.current.addEventListener('loadedmetadata', handler);
    } else {
      const rate = Math.max(0.5, Math.min(2, playingClip.playbackRate));
      if (Math.abs(videoRef.current.playbackRate - rate) > 0.01) {
        console.log('Updating playback rate:', rate);
        videoRef.current.playbackRate = rate;
      }

      const volume = Math.max(0, Math.min(2, globalVolume * playingClip.volume));
      if (Math.abs(videoRef.current.volume - volume) > 0.01) {
        console.log('Updating volume:', volume);
        videoRef.current.volume = volume;
      }
    }
  }, [playingClip?.path, playingClip?.playbackRate, playingClip?.volume, globalVolume, videoSrc, isPlaying, getCurrentClip, getVideoTimeForClip, playVideo]);

  useEffect(() => {
    if (videoRef.current) {
      if (isPlaying) {
        playVideo();
      } else {
        videoRef.current.pause();
      }
    }
  }, [isPlaying, playVideo]);

  const handleTimeUpdate = () => {
    if (!videoRef.current || isSeeking.current || clips.length === 0) return;
    
    if (isClipSwitching.current) return;

    const clipInfo = getCurrentClip();
    if (!clipInfo) {
      return;
    }

    const { clip, index } = clipInfo;
    const videoTime = videoRef.current.currentTime;
    
    if (videoTime < clip.start - 0.01) {
      videoRef.current.currentTime = clip.start;
      return;
    }

    if (videoTime >= clip.end - 0.05) {
      const nextIndex = index + 1;
      
      if (nextIndex < clips.length) {
        const nextClip = clips[nextIndex];
        const nextPosition = getClipPosition(nextIndex);
        if (nextPosition) {
          isClipSwitching.current = true;
          setCurrentPreviewClipIndex(nextIndex);
          setActiveClip(nextClip.id);
          setGlobalCurrentTime(nextPosition.start);
          setCurrentTime(0);
          
          const newSrc = convertFileSrc(nextClip.path);
          if (videoSrc !== newSrc) {
            setVideoSrc(newSrc);
            videoRef.current.src = newSrc;
            videoRef.current.load();
            
            const handler = () => {
              if (videoRef.current) {
                videoRef.current.currentTime = nextClip.start;
                if (isPlaying) {
                  playVideo();
                }
                videoRef.current.removeEventListener('loadedmetadata', handler);
              }
            };
            videoRef.current.addEventListener('loadedmetadata', handler);
          } else {
            videoRef.current.currentTime = nextClip.start;
            videoRef.current.playbackRate = nextClip.playbackRate;
            videoRef.current.volume = globalVolume * nextClip.volume;
            if (isPlaying) {
              playVideo();
            }
          }
          
          setTimeout(() => {
            isClipSwitching.current = false;
          }, 200);
        }
      } else {
        setIsPlaying(false);
        setGlobalCurrentTime(0);
        lastVideoTimeUpdate.current = 0;
        if (clips.length > 0) {
          const firstClip = clips[0];
          setActiveClip(firstClip.id);
          setCurrentTime(0);
          if (videoRef.current) {
            videoRef.current.currentTime = firstClip.start;
          }
        }
      }
      return;
    }

    const position = getClipPosition(index);
    if (position) {
      const localTime = getLocalTimeFromVideo(clip, videoTime);
      const newGlobalTime = position.start + localTime;
      
      if (Math.abs(globalCurrentTime - newGlobalTime) > 0.05) {
        lastVideoTimeUpdate.current = newGlobalTime;
        setGlobalCurrentTime(newGlobalTime);
        setCurrentTime(localTime);
      }
    }
  };

  const togglePlay = () => {
    if (clips.length === 0) return;
    setIsPlaying(!isPlaying);
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newTime = parseFloat(e.target.value);
    
    setGlobalCurrentTime(newTime);
    setCurrentTime(newTime);
    lastVideoTimeUpdate.current = newTime;
    
    const clipInfo = getClipAtGlobalTime(newTime);
    if (clipInfo && videoRef.current) {
      const targetTime = getVideoTimeForClip(clipInfo.clip, clipInfo.localTime);
      videoRef.current.currentTime = targetTime;
      setActiveClip(clipInfo.clip.id);
    }
  };

  const handleSeekStart = () => {
    isSeeking.current = true;
  };

  const handleSeekEnd = () => {
    isSeeking.current = false;
    const clipInfo = getClipAtGlobalTime(globalCurrentTime);
    if (clipInfo && videoRef.current) {
      videoRef.current.currentTime = getVideoTimeForClip(clipInfo.clip, clipInfo.localTime);
      lastVideoTimeUpdate.current = globalCurrentTime;
    }
  };

  const displayClip = currentClipInfo?.clip || activeClip;

  if (!displayClip || clips.length === 0) {
    return (
      <div className="w-full h-full flex flex-col bg-bg-primary relative">
        <div className="flex-1 flex items-center justify-center bg-bg-primary relative overflow-hidden">
          <div className="text-text-secondary flex flex-col items-center justify-center h-full">
            <div className="mb-2">{t('preview.noClipSelected')}</div>
            <div className="text-xs text-text-muted">{t('preview.selectClipHint')}</div>
          </div>
        </div>
        <div className="h-12 bg-bg-elevated border-t border-border-primary flex items-center px-4 space-x-4">
          <button 
            onClick={togglePlay}
            disabled={true}
            className="text-text-primary hover:text-accent focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 24 24"><path d="M8 5v14l11-7z"></path></svg>
          </button>
          <div className="text-xs font-mono text-text-secondary w-20 text-center">0:00.0</div>
          <input
            type="range"
            min="0"
            max="100"
            value="0"
            disabled={true}
            className="flex-1 h-1 bg-bg-surface rounded-lg appearance-none cursor-pointer accent-accent hover:accent-accent-hover"
          />
          <div className="text-xs font-mono text-text-muted w-20 text-center">0:00.0</div>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full h-full flex flex-col bg-bg-primary relative group">
      <div className="flex-1 flex items-center justify-center bg-bg-primary relative overflow-hidden">
        <video
          ref={videoRef}
          className="max-h-full max-w-full shadow-2xl"
          onTimeUpdate={handleTimeUpdate}
          onEnded={() => {
            console.log('Video ended event');
          }}
          onClick={togglePlay}
          onError={(e) => console.error('Video Error:', e, displayClip.path)}
          preload="auto"
          muted={false}
        />
        
        {clips.length > 1 && (
          <div className="absolute top-2 left-2 bg-black/60 backdrop-blur-sm rounded px-2 py-1 text-xs text-white">
            {t('preview.previewingProject')} {currentPreviewClipIndex + 1}/{clips.length}: {displayClip.name}
          </div>
        )}
      </div>

      <div className="h-12 bg-bg-elevated border-t border-border-primary flex items-center px-4 space-x-4">
        <button 
          onClick={togglePlay}
          disabled={!displayClip}
          className="text-text-primary hover:text-accent focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          {isPlaying ? (
             <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 24 24"><path d="M6 4h4v16H6V4zm8 0h4v16h-4V4z"></path></svg>
          ) : (
             <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 24 24"><path d="M8 5v14l11-7z"></path></svg>
          )}
        </button>

        <div className="text-xs font-mono text-text-secondary w-20 text-center">
            {formatTime(globalCurrentTime)}
        </div>

        <input
          type="range"
          min="0"
          max={totalDuration || 100}
          step="0.01"
          value={globalCurrentTime}
          onChange={handleSeek}
          onMouseDown={handleSeekStart}
          onMouseUp={handleSeekEnd}
          disabled={!displayClip}
          className="flex-1 h-1 bg-bg-surface rounded-lg appearance-none cursor-pointer accent-accent hover:accent-accent-hover"
        />
        
        <div className="text-xs font-mono text-text-muted w-20 text-center">
            {formatTime(totalDuration)}
        </div>
      </div>
    </div>
  );
};

export default Preview;
