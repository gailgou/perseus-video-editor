import { useState, useMemo } from 'react';
import { useProjectStore } from '../../stores/useProjectStore';
import clsx from 'clsx';
import { useLanguage } from '../LanguageProvider';

const Timeline = () => {
  const { 
    clips, 
    activeClipId, 
    setActiveClip, 
    currentTime, 
    globalCurrentTime,
    reorderClips, 
    updateClip,
    totalDuration,
    getClipAtGlobalTime,
    getClipPosition,
    getActualDuration,
    setClipPlaybackRate,
    setClipVolume,
    toggleClipReverse
  } = useProjectStore();
  
  const [pixelsPerSecond, setPixelsPerSecond] = useState(10);
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const { t } = useLanguage();
  
  const [trimming, setTrimming] = useState<{ id: string; type: 'start' | 'end'; initialX: number; initialValue: number } | null>(null);

  const activeClip = clips.find(c => c.id === activeClipId);

  const clipPositions = useMemo(() => {
    const positions: { start: number; end: number }[] = [];
    let currentPos = 0;
    clips.forEach(clip => {
      const actualDuration = getActualDuration(clip);
      positions.push({ start: currentPos, end: currentPos + actualDuration });
      currentPos += actualDuration;
    });
    return positions;
  }, [clips, getActualDuration]);

  const handleDragStart = (index: number) => {
    if (trimming) return;
    setDraggedIndex(index);
    setDragOverIndex(null);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDrop = (index: number) => {
    if (draggedIndex !== null && draggedIndex !== index) {
      reorderClips(draggedIndex, index);
    }
    setDraggedIndex(null);
    setDragOverIndex(null);
  };

  const startTrim = (e: React.MouseEvent, id: string, type: 'start' | 'end', initialValue: number) => {
    e.stopPropagation();
    setTrimming({ id, type, initialX: e.clientX, initialValue });

    const handleMouseMove = (moveEvent: MouseEvent) => {
        const deltaX = moveEvent.clientX - e.clientX;
        const deltaTime = deltaX / pixelsPerSecond;
        const clip = useProjectStore.getState().clips.find(c => c.id === id);
        if (!clip) return;

        if (type === 'start') {
            const newStart = Math.max(0, Math.min(clip.end - 0.1, initialValue + deltaTime));
            updateClip(id, { start: newStart });
        } else {
            const newEnd = Math.max(clip.start + 0.1, Math.min(clip.sourceDuration, initialValue + deltaTime));
            updateClip(id, { end: newEnd });
        }
    };

    const handleMouseUp = () => {
        setTrimming(null);
        window.removeEventListener('mousemove', handleMouseMove);
        window.removeEventListener('mouseup', handleMouseUp);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
  };

  const globalPlayheadPos = globalCurrentTime * pixelsPerSecond;
  const activeClipInPreview = getClipAtGlobalTime(globalCurrentTime);

  const handleTimelineClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (clips.length === 0) return;
    
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickTime = clickX / pixelsPerSecond;
    
    if (clickTime >= 0 && clickTime <= totalDuration) {
      const clipInfo = getClipAtGlobalTime(clickTime);
      if (clipInfo) {
        setActiveClip(clipInfo.clip.id);
        setGlobalCurrentTime(clickTime);
      }
    }
  };

  const handlePlaybackRateChange = (rate: number) => {
    if (activeClipId) {
      setClipPlaybackRate(activeClipId, rate);
    }
  };

  const handleClipVolumeChange = (volume: number) => {
    if (activeClipId) {
      setClipVolume(activeClipId, volume);
    }
  };

  const handleReverseToggle = () => {
    if (activeClipId) {
      toggleClipReverse(activeClipId);
    }
  };

  return (
    <div className="flex-1 flex flex-col overflow-hidden bg-bg-secondary">
      <div className="h-8 border-b border-border-primary flex items-center justify-between px-4 bg-bg-elevated/50 backdrop-blur-sm">
        <div className="flex items-center space-x-3">
          <div className="text-[10px] uppercase tracking-wider text-text-secondary font-bold">{t('timeline.title')}</div>
          {clips.length > 0 && (
            <div className="text-[10px] text-text-muted">
              {t('timeline.totalDuration')}: {totalDuration.toFixed(1)}s | {clips.length} clips
            </div>
          )}
        </div>
        <div className="flex items-center space-x-3">
          <span className="text-[10px] text-text-secondary">{t('timeline.zoom')}</span>
          <input 
            type="range" 
            min="1" 
            max="100" 
            value={pixelsPerSecond} 
            onChange={(e) => setPixelsPerSecond(parseInt(e.target.value))}
            className="w-24 h-1 bg-bg-elevated rounded-lg appearance-none cursor-pointer accent-accent"
          />
        </div>
      </div>

      <div className="flex-1 flex overflow-hidden">
        {activeClip && (
          <div className="w-56 border-r border-border-primary bg-bg-elevated p-3 flex flex-col overflow-y-auto">
            <div className="text-[10px] uppercase tracking-wider text-text-secondary font-bold mb-3">{t('timeline.clipProperties')}</div>
            
            <div className="space-y-4">
              <div className="space-y-1.5">
                <div className="text-[10px] text-text-medium font-medium">{t('timeline.clipName')}</div>
                <div className="text-xs text-text-secondary bg-bg-secondary px-2 py-1.5 rounded truncate">
                  {activeClip.name}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-[10px] text-text-medium font-medium">{t('timeline.speed')}</div>
                <select
                  value={activeClip.playbackRate}
                  onChange={(e) => handlePlaybackRateChange(parseFloat(e.target.value))}
                  className="w-full text-xs bg-bg-secondary border border-border-primary rounded px-2 py-1.5 text-text-primary focus:outline-none focus:border-accent"
                >
                  <option value="0.5">0.5x - {t('timeline.speedSlow')}</option>
                  <option value="0.75">0.75x</option>
                  <option value="1">1x - {t('timeline.speedNormal')}</option>
                  <option value="1.25">1.25x</option>
                  <option value="1.5">1.5x</option>
                  <option value="2">2x - {t('timeline.speedFast')}</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] text-text-medium font-medium">{t('timeline.reverse')}</span>
                  <button
                    onClick={handleReverseToggle}
                    className={clsx(
                      "flex items-center space-x-1 px-2 py-1 rounded text-[10px] font-medium transition-colors",
                      activeClip.isReversed
                        ? "bg-purple-500/20 text-purple-300"
                        : "bg-bg-secondary text-text-secondary hover:bg-bg-surface"
                    )}
                  >
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12.066 11.2a1 1 0 000 1.6l5.334 4A1 1 0 0019 16V8a1 1 0 00-1.6-.8l-5.333 4zM4.066 11.2a1 1 0 000 1.6l5.334 4A1 1 0 0011 16V8a1 1 0 00-1.6-.8l-5.334 4z"></path>
                    </svg>
                    <span>{activeClip.isReversed ? t('timeline.reverseOn') : t('timeline.reverseOff')}</span>
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] text-text-medium font-medium">{t('timeline.clipVolume')}</span>
                  <span className="text-[10px] text-text-muted">{(activeClip.volume * 100).toFixed(0)}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="2"
                  step="0.1"
                  value={activeClip.volume}
                  onChange={(e) => handleClipVolumeChange(parseFloat(e.target.value))}
                  className="w-full h-1.5 bg-bg-secondary rounded-lg appearance-none cursor-pointer accent-accent"
                />
                <div className="flex justify-between text-[9px] text-text-muted">
                  <span>0%</span>
                  <span>100%</span>
                  <span>200%</span>
                </div>
              </div>

              <div className="space-y-1.5 pt-2 border-t border-border-primary">
                <div className="text-[10px] text-text-medium font-medium">{t('timeline.duration')}</div>
                <div className="grid grid-cols-2 gap-2 text-[10px]">
                  <div className="bg-bg-secondary px-2 py-1.5 rounded">
                    <div className="text-text-muted">{t('timeline.actualDuration')}</div>
                    <div className="text-text-secondary font-medium">{getActualDuration(activeClip).toFixed(2)}s</div>
                  </div>
                  <div className="bg-bg-secondary px-2 py-1.5 rounded">
                    <div className="text-text-muted">{t('timeline.sourceDuration')}</div>
                    <div className="text-text-secondary font-medium">{(activeClip.end - activeClip.start).toFixed(2)}s</div>
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-[10px] text-text-medium font-medium">{t('timeline.trimRange')}</div>
                <div className="grid grid-cols-2 gap-2 text-[10px]">
                  <div className="bg-bg-secondary px-2 py-1.5 rounded">
                    <div className="text-text-muted">{t('timeline.trimStart')}</div>
                    <div className="text-text-secondary font-medium">{activeClip.start.toFixed(2)}s</div>
                  </div>
                  <div className="bg-bg-secondary px-2 py-1.5 rounded">
                    <div className="text-text-muted">{t('timeline.trimEnd')}</div>
                    <div className="text-text-secondary font-medium">{activeClip.end.toFixed(2)}s</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="flex-1 overflow-x-auto p-4 relative" onClick={handleTimelineClick}>
          <div className="flex h-24 items-center relative" style={{ minWidth: `${Math.max(800, totalDuration * pixelsPerSecond + 100)}px` }}>
             {clips.length > 0 && globalPlayheadPos >= 0 && (
               <div 
                 className="absolute top-0 bottom-0 w-0.5 bg-red-500 z-30 shadow-[0_0_10px_rgba(239,68,68,0.6)] pointer-events-none"
                 style={{ left: `${globalPlayheadPos}px` }}
               >
                 <div className="absolute -top-1 left-1/2 -translate-x-1/2 w-0 h-0 border-l-4 border-r-4 border-t-8 border-l-transparent border-r-transparent border-t-red-500" />
               </div>
             )}

             {clips.map((clip, index) => {
               const actualDuration = getActualDuration(clip);
               const width = Math.max(60, actualDuration * pixelsPerSecond);
               const isActive = activeClipId === clip.id;
               const isDragOver = dragOverIndex === index && draggedIndex !== index;
               const isActiveInPreview = activeClipInPreview?.index === index;
               const isDragging = draggedIndex === index;
               
               const hasEffects = clip.playbackRate !== 1 || clip.isReversed || clip.volume !== 1;
               
               return (
                 <div
                   key={clip.id}
                   draggable={!trimming}
                   onDragStart={() => handleDragStart(index)}
                   onDragOver={handleDragOver}
                   onDragLeave={() => setDragOverIndex(null)}
                   onDrop={() => handleDrop(index)}
                   onClick={(e) => {
                     e.stopPropagation();
                     setActiveClip(clip.id);
                     const position = getClipPosition(index);
                     if (position) {
                       setGlobalCurrentTime(position.start);
                     }
                   }}
                   className={clsx(
                     "h-20 rounded border cursor-move select-none transition flex flex-col justify-between relative overflow-visible group flex-shrink-0",
                     isActive 
                      ? "bg-accent-glow border-accent shadow-[0_0_15px_rgba(245,158,11,0.2)]" 
                      : isActiveInPreview
                      ? "bg-green-900/30 border-green-500/50"
                      : "bg-bg-elevated border-border-primary hover:bg-bg-surface hover:border-text-muted",
                     isDragging && "opacity-40 scale-95",
                     isDragOver && "ring-2 ring-accent ring-offset-1 ring-offset-bg-secondary"
                   )}
                   style={{ 
                      width: `${width}px`, 
                      marginLeft: index > 0 ? '2px' : '0',
                      backgroundImage: clip.waveform ? `url(${clip.waveform})` : undefined,
                      backgroundSize: `${clip.sourceDuration * pixelsPerSecond}px 200%`,
                      backgroundPosition: `-${clip.start * pixelsPerSecond}px center`,
                      backgroundRepeat: 'no-repeat'
                   }}
                 >
                   {isDragOver && draggedIndex !== null && (
                     <div className={clsx(
                       "absolute top-0 bottom-0 w-1 bg-accent rounded z-40",
                       draggedIndex > index ? "-left-1" : "-right-1"
                     )} />
                   )}

                   <div 
                     className="absolute left-0 top-0 bottom-0 w-2 cursor-ew-resize bg-accent/0 group-hover:bg-accent/20 hover:!bg-accent z-30 transition-colors rounded-l"
                     onMouseDown={(e) => {
                       e.stopPropagation();
                       startTrim(e, clip.id, 'start', clip.start);
                     }}
                   />
                   <div 
                     className="absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize bg-accent/0 group-hover:bg-accent/20 hover:!bg-accent z-30 transition-colors rounded-r"
                     onMouseDown={(e) => {
                       e.stopPropagation();
                       startTrim(e, clip.id, 'end', clip.end);
                     }}
                   />

                   <div className="p-2 overflow-hidden pointer-events-none">
                      <div className="flex items-center justify-between">
                        <div className={clsx(
                            "text-[10px] font-medium truncate z-10",
                            isActive ? "text-accent" : isActiveInPreview ? "text-green-400" : "text-text-secondary"
                        )}>{clip.name}</div>
                        {hasEffects && (
                          <div className="flex items-center space-x-1 ml-1">
                            {clip.isReversed && (
                              <span className="text-[8px] bg-purple-500/30 text-purple-300 px-1 rounded" title="Reversed">R</span>
                            )}
                            {clip.playbackRate !== 1 && (
                              <span className="text-[8px] bg-blue-500/30 text-blue-300 px-1 rounded" title={`Speed: ${clip.playbackRate}x`}>{clip.playbackRate}x</span>
                            )}
                            {clip.volume !== 1 && (
                              <span className="text-[8px] bg-orange-500/30 text-orange-300 px-1 rounded" title={`Volume: ${(clip.volume * 100).toFixed(0)}%`}>{(clip.volume * 100).toFixed(0)}%</span>
                            )}
                          </div>
                        )}
                      </div>
                      {isActiveInPreview && activeClipInPreview && (
                        <div className="text-[9px] text-green-400/80">
                          {t('timeline.playing')}: {activeClipInPreview.localTime.toFixed(1)}s
                        </div>
                      )}
                   </div>
                   
                   {isActive && !isActiveInPreview && (
                     <div 
                       className="absolute top-0 bottom-0 w-0.5 bg-accent z-20 shadow-[0_0_8px_rgba(245,158,11,0.5)] pointer-events-none"
                       style={{ left: `${currentTime * pixelsPerSecond}px` }}
                     />
                   )}
                   
                   <div className="p-2 pt-0 z-10 text-right pointer-events-none">
                      <div className="text-[9px] text-text-muted">
                        {actualDuration.toFixed(1)}s
                        {clip.playbackRate !== 1 && <span className="text-text-muted/60 ml-1">({(clip.end - clip.start).toFixed(1)}s)</span>}
                      </div>
                   </div>
                 </div>
               );
             })}
             {clips.length === 0 && (
               <div className="text-text-muted text-sm ml-4 italic">{t('timeline.emptyState')}</div>
             )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default Timeline;
