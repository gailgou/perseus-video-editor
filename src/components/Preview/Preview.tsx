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

const PRELOAD_THRESHOLD = 3;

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
    setActiveClip
  } = useProjectStore();
  
  const activeClip = clips.find((c) => c.id === activeClipId);
  const videoRef = useRef<HTMLVideoElement>(null);
  const preloadVideoRef = useRef<HTMLVideoElement>(null);
  const isSeeking = useRef(false);
  const currentPathRef = useRef<string | null>(null);
  const preloadPathRef = useRef<string | null>(null);
  const { t } = useLanguage();
  
  const lastVideoTimeUpdate = useRef<number>(0);
  const isClipSwitching = useRef(false);
  const pendingPlayRef = useRef(false);
  const [currentPreviewClipIndex, setCurrentPreviewClipIndex] = useState<number>(0);
  const preloadStateRef = useRef<{ path: string; loaded: boolean } | null>(null);
  const lastClipIndexRef = useRef<number>(-1);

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
        pendingPlayRef.current = true;
      });
    }
  }, []);

  const preloadNextClip = useCallback((currentIndex: number) => {
    if (!preloadVideoRef.current || clips.length <= 1) return;
    
    const nextIndex = currentIndex + 1;
    if (nextIndex >= clips.length) return;
    
    const nextClip = clips[nextIndex];
    const nextPath = nextClip.path;
    
    if (preloadPathRef.current === nextPath) {
      return;
    }
    
    console.log('Preloading next clip:', nextClip.name);
    preloadPathRef.current = nextPath;
    preloadStateRef.current = { path: nextPath, loaded: false };
    
    const handleCanPlayThrough = () => {
      console.log('Preloaded clip ready:', nextClip.name);
      if (preloadStateRef.current && preloadStateRef.current.path === nextPath) {
        preloadStateRef.current.loaded = true;
      }
      preloadVideoRef.current?.removeEventListener('canplaythrough', handleCanPlayThrough);
    };
    
    preloadVideoRef.current.addEventListener('canplaythrough', handleCanPlayThrough);
    preloadVideoRef.current.src = convertFileSrc(nextPath);
    preloadVideoRef.current.load();
  }, [clips]);

  const switchToClip = useCallback((index: number, localTime: number = 0, shouldPlay: boolean = isPlaying) => {
    if (index < 0 || index >= clips.length) return;
    
    const clip = clips[index];
    const position = getClipPosition(index);
    
    if (!position || !videoRef.current) return;
    
    console.log('Switching to clip:', index, clip.name, 'localTime:', localTime, 'shouldPlay:', shouldPlay);
    
    isClipSwitching.current = true;
    setCurrentPreviewClipIndex(index);
    lastClipIndexRef.current = index;
    
    const targetSeekTime = clip.start + localTime;
    const currentPath = currentPathRef.current;
    const needReload = clip.path !== currentPath;
    
    setActiveClip(clip.id);
    
    const globalTime = position.start + localTime;
    setGlobalCurrentTime(globalTime);
    setCurrentTime(localTime);
    lastVideoTimeUpdate.current = globalTime;
    
    const isPreloaded = preloadStateRef.current && 
      preloadStateRef.current.path === clip.path && 
      preloadStateRef.current.loaded;
    
    if (needReload) {
      console.log('Need to load new source:', clip.path, 'isPreloaded:', isPreloaded);
      
      if (preloadVideoRef.current && isPreloaded) {
        console.log('Using preloaded video');
        
        const preloadSrc = preloadVideoRef.current.src;
        
        preloadVideoRef.current.pause();
        
        videoRef.current.src = preloadSrc;
        
        preloadPathRef.current = null;
        preloadStateRef.current = null;
        
        currentPathRef.current = clip.path;
        
        videoRef.current.currentTime = targetSeekTime;
        
        if (shouldPlay || pendingPlayRef.current) {
          videoRef.current.play().catch(() => {
            pendingPlayRef.current = true;
          });
          pendingPlayRef.current = false;
        }
        
        isClipSwitching.current = false;
        preloadNextClip(index);
        return;
      }
      
      console.log('Loading video from scratch');
      
      const handleLoadedData = () => {
        if (!videoRef.current) return;
        
        console.log('Video loadeddata, seeking to:', targetSeekTime);
        
        videoRef.current.currentTime = targetSeekTime;
        
        const handleSeeked = () => {
          if (!videoRef.current) return;
          
          console.log('Seek completed');
          
          if (shouldPlay || pendingPlayRef.current) {
            console.log('Starting playback');
            videoRef.current.play().catch(() => {
              pendingPlayRef.current = true;
            });
            pendingPlayRef.current = false;
          }
          
          isClipSwitching.current = false;
          videoRef.current.removeEventListener('seeked', handleSeeked);
          
          preloadNextClip(index);
        };
        
        videoRef.current.addEventListener('seeked', handleSeeked);
        videoRef.current.removeEventListener('loadeddata', handleLoadedData);
      };
      
      videoRef.current.addEventListener('loadeddata', handleLoadedData);
      
      currentPathRef.current = clip.path;
      videoRef.current.src = convertFileSrc(clip.path);
      videoRef.current.load();
    } else {
      console.log('Same source, just seeking to:', targetSeekTime);
      
      const handleSeeked = () => {
        if (!videoRef.current) return;
        
        if (shouldPlay || pendingPlayRef.current) {
          videoRef.current.play().catch(() => {
            pendingPlayRef.current = true;
          });
          pendingPlayRef.current = false;
        }
        
        isClipSwitching.current = false;
        videoRef.current.removeEventListener('seeked', handleSeeked);
      };
      
      videoRef.current.addEventListener('seeked', handleSeeked);
      videoRef.current.currentTime = targetSeekTime;
    }
  }, [clips, getClipPosition, setActiveClip, setGlobalCurrentTime, setCurrentTime, isPlaying, preloadNextClip]);

  useEffect(() => {
    if (videoRef.current) {
      if (isPlaying && !isClipSwitching.current) {
        playVideo();
      } else {
        videoRef.current.pause();
      }
    }
  }, [isPlaying, playVideo]);

  useEffect(() => {
    if (!videoRef.current || clips.length === 0) return;
    
    const clipInfo = getCurrentClip();
    if (!clipInfo) return;
    
    if (Math.abs(globalCurrentTime - lastVideoTimeUpdate.current) < 0.1) {
      return;
    }

    const { clip, index, localTime } = clipInfo;
    
    if (clip.path !== currentPathRef.current) {
      console.log('Global time changed, switching to clip:', index);
      switchToClip(index, localTime);
    } else {
      const targetTime = clip.start + localTime;
      if (Math.abs(videoRef.current.currentTime - targetTime) > 0.2) {
        console.log('Seeking to:', targetTime);
        videoRef.current.currentTime = targetTime;
      }
    }
  }, [globalCurrentTime, getCurrentClip, switchToClip, clips.length]);

  const handleTimeUpdate = () => {
    if (!videoRef.current || isSeeking.current || clips.length === 0) return;
    
    if (isClipSwitching.current) return;

    const clipInfo = getCurrentClip();
    if (!clipInfo) {
      console.log('No clip info at global time:', globalCurrentTime);
      return;
    }

    const { clip, index } = clipInfo;
    const videoTime = videoRef.current.currentTime;
    const remainingTime = clip.end - videoTime;
    
    if (remainingTime <= PRELOAD_THRESHOLD && remainingTime > 0) {
      preloadNextClip(index);
    }
    
    if (videoTime < clip.start - 0.01) {
      console.log('Video time before clip start, seeking:', videoTime, clip.start);
      videoRef.current.currentTime = clip.start;
      return;
    }

    if (videoTime >= clip.end - 0.05) {
      console.log('Clip ended, videoTime:', videoTime, 'clip.end:', clip.end);
      const nextIndex = index + 1;
      
      if (nextIndex < clips.length) {
        console.log('Switching to next clip:', nextIndex);
        pendingPlayRef.current = true;
        switchToClip(nextIndex, 0, true);
      } else {
        console.log('All clips ended, pausing');
        setIsPlaying(false);
        setGlobalCurrentTime(0);
        lastVideoTimeUpdate.current = 0;
        currentPathRef.current = null;
        switchToClip(0, 0, false);
      }
      return;
    }

    const position = getClipPosition(index);
    if (position) {
      const localTime = videoTime - clip.start;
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
    
    const clipInfo = getCurrentClip();
    if (!isPlaying && clipInfo && videoRef.current) {
      if (clipInfo.clip.path !== currentPathRef.current) {
        pendingPlayRef.current = true;
        switchToClip(clipInfo.index, clipInfo.localTime, true);
        return;
      }
    }
    setIsPlaying(!isPlaying);
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newTime = parseFloat(e.target.value);
    
    setGlobalCurrentTime(newTime);
    setCurrentTime(newTime);
    lastVideoTimeUpdate.current = newTime;
    
    const clipInfo = getClipAtGlobalTime(newTime);
    if (clipInfo && videoRef.current) {
      const targetTime = clipInfo.clip.start + clipInfo.localTime;
      if (clipInfo.clip.path !== currentPathRef.current) {
        switchToClip(clipInfo.index, clipInfo.localTime, isPlaying);
      } else {
        videoRef.current.currentTime = targetTime;
      }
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
      const targetTime = clipInfo.clip.start + clipInfo.localTime;
      if (clipInfo.clip.path !== currentPathRef.current) {
        switchToClip(clipInfo.index, clipInfo.localTime, isPlaying);
      } else {
        videoRef.current.currentTime = targetTime;
      }
      lastVideoTimeUpdate.current = globalCurrentTime;
    }
  };

  useEffect(() => {
    if (clips.length === 0) {
      currentPathRef.current = null;
      preloadPathRef.current = null;
      preloadStateRef.current = null;
      return;
    }
    
    const clipInfo = getCurrentClip();
    if (clipInfo) {
      if (clipInfo.clip.path !== currentPathRef.current) {
        switchToClip(clipInfo.index, clipInfo.localTime, isPlaying);
      }
    } else {
      switchToClip(0, 0, isPlaying);
    }
  }, [clips.length]);

  useEffect(() => {
    if (clips.length > 0 && activeClip && currentPathRef.current === null) {
      const index = clips.findIndex(c => c.id === activeClipId);
      if (index >= 0) {
        switchToClip(index, 0, isPlaying);
      }
    }
  }, [activeClipId, clips.length]);

  useEffect(() => {
    const currentClipInfo = getCurrentClip();
    if (currentClipInfo && currentClipInfo.index !== lastClipIndexRef.current) {
      lastClipIndexRef.current = currentClipInfo.index;
      preloadNextClip(currentClipInfo.index);
    }
  }, [getCurrentClip, preloadNextClip]);

  const displayClip = getCurrentClip()?.clip || activeClip;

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
      <video
        ref={preloadVideoRef}
        className="hidden"
        preload="auto"
        muted
        playsInline
      />
      
      <div className="flex-1 flex items-center justify-center bg-bg-primary relative overflow-hidden">
        <video
          ref={videoRef}
          src={currentPathRef.current ? convertFileSrc(currentPathRef.current) : convertFileSrc(displayClip.path)}
          className="max-h-full max-w-full shadow-2xl"
          onTimeUpdate={handleTimeUpdate}
          onEnded={() => {
            console.log('Video ended event');
          }}
          onClick={togglePlay}
          onError={(e) => console.error('Video Error:', e, currentPathRef.current || displayClip.path)}
          preload="auto"
          muted={false}
          playsInline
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
