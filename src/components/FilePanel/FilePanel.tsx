import { useState } from 'react';
import { useProjectStore } from '../../stores/useProjectStore';
import clsx from 'clsx';
import { useLanguage } from '../LanguageProvider';
import { api } from '../../lib/api';
import { bro } from '../../lib/analytics';

const FilePanel = () => {
  const { clips, addClip, setActiveClip, activeClipId, reorderClips } = useProjectStore();
  const [isImporting, setIsImporting] = useState(false);
  const { t } = useLanguage();

  const handleMoveUp = (e: React.MouseEvent, index: number) => {
    e.stopPropagation();
    if (index > 0) {
      reorderClips(index, index - 1);
    }
  };

  const handleMoveDown = (e: React.MouseEvent, index: number) => {
    e.stopPropagation();
    if (index < clips.length - 1) {
      reorderClips(index, index + 1);
    }
  };

  const handleImport = async () => {
    try {
      const filePaths = await api.openFile();

      if (filePaths && filePaths.length > 0) {
        setIsImporting(true);
        for (const path of filePaths) {
          const name = path.split('/').pop() || 'Unknown';
          let duration = 10;
          let thumbnail = undefined;

          try {
            const metadata = await api.getMetadata(path);
            if (metadata && metadata.duration) {
              duration = metadata.duration;
            }
          } catch (error) {
            console.warn('Failed to get metadata for', path, error);
          }

          try {
            const thumb = await api.getThumbnail(path);
            if (thumb) {
              thumbnail = thumb;
            }
          } catch (error) {
            console.warn('Failed to get thumbnail for', path, error);
          }

          let waveform = undefined;
          try {
            const wave = await api.getWaveform(path);
            if (wave) {
              waveform = wave;
            }
          } catch (error) {
            console.warn('Failed to get waveform for', path, error);
          }

          addClip({
            path,
            name,
            duration,
            sourceDuration: duration,
            thumbnail,
            waveform
          });

          const ext = name.split('.').pop()?.toLowerCase() || 'unknown';
          bro.track('video_imported', { format: ext, duration: Math.round(duration) });
        }
      }
    } catch (e) {
      console.error('Error during import:', e);
      alert(t('filePanel.importError') + ': ' + e);
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-bg-secondary relative">
      {isImporting && (
        <div className="absolute inset-0 z-50 bg-bg-secondary/80 backdrop-blur-sm flex flex-col items-center justify-center">
          <div className="w-8 h-8 border-4 border-accent border-t-transparent rounded-full animate-spin mb-3"></div>
          <div className="text-sm font-medium text-accent animate-pulse">{t('filePanel.importing')}</div>
        </div>
      )}

      <div className="p-4 border-b border-border-primary flex justify-between items-center">
        <h2 className="font-semibold text-sm uppercase tracking-wider text-text-secondary">{t('filePanel.title')}</h2>
        <button 
          onClick={handleImport}
          className="bg-accent hover:bg-accent-hover text-bg-primary px-3 py-1 rounded text-xs font-bold transition"
        >
          {t('common.import')}
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-2">
        {clips.length === 0 ? (
          <div className="text-center text-text-muted text-sm mt-10">
            {t('filePanel.noFiles')}
          </div>
        ) : (
          clips.map((clip, index) => {
            const isFirst = index === 0;
            const isLast = index === clips.length - 1;

            return (
              <div 
                key={clip.id}
                onClick={() => setActiveClip(clip.id)}
                className={clsx(
                  "p-2 bg-bg-elevated rounded hover:bg-bg-surface cursor-pointer flex items-center space-x-2 group border border-transparent hover:border-border-primary transition-all relative",
                  activeClipId === clip.id ? "border-accent ring-1 ring-accent-dim" : ""
                )}
              >
                <div className="flex flex-col space-y-1 flex-shrink-0">
                  <button
                    onClick={(e) => handleMoveUp(e, index)}
                    disabled={isFirst}
                    className={clsx(
                      "w-5 h-5 flex items-center justify-center rounded text-xs transition",
                      isFirst 
                        ? "text-text-muted/30 cursor-not-allowed" 
                        : "text-text-muted hover:text-accent hover:bg-accent/10"
                    )}
                    title="Move Up"
                  >
                    <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 24 24">
                      <path d="M7 14l5-5 5 5H7z"/>
                    </svg>
                  </button>
                  <button
                    onClick={(e) => handleMoveDown(e, index)}
                    disabled={isLast}
                    className={clsx(
                      "w-5 h-5 flex items-center justify-center rounded text-xs transition",
                      isLast 
                        ? "text-text-muted/30 cursor-not-allowed" 
                        : "text-text-muted hover:text-accent hover:bg-accent/10"
                    )}
                    title="Move Down"
                  >
                    <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 24 24">
                      <path d="M7 10l5 5 5-5H7z"/>
                    </svg>
                  </button>
                </div>

                <div className="w-16 h-9 bg-bg-primary rounded overflow-hidden flex-shrink-0 relative">
                  {clip.thumbnail ? (
                    <img src={clip.thumbnail} alt={clip.name} className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-xs text-text-muted">
                      {t('filePanel.noImg')}
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium truncate text-text-primary group-hover:text-accent transition-colors">{clip.name}</div>
                  <div className="text-xs text-text-secondary">{clip.duration.toFixed(1)}s</div>
                </div>

                <div className="flex-shrink-0 text-[10px] text-text-muted font-mono">
                  #{index + 1}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

export default FilePanel;
