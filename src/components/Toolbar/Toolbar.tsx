import { useState, useEffect } from 'react';
import { useProjectStore } from '../../stores/useProjectStore';
import { ThemeToggle } from '../ThemeToggle';
import { useLanguage } from '../LanguageProvider';
import { LanguageToggle } from '../LanguageToggle';
import { api } from '../../lib/api';
import { bro } from '../../lib/analytics';

const Toolbar = () => {
  const { 
    activeClipId, 
    currentTime, 
    removeClip, 
    splitClip, 
    clips, 
    setNotification,
    globalVolume,
    setGlobalVolume,
    getClipAtGlobalTime,
    globalCurrentTime,
    setActiveClip
  } = useProjectStore();
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const { t } = useLanguage();

  const activeClip = clips.find(c => c.id === activeClipId);

  useEffect(() => {
    const unlisten = api.onExportProgress((percent) => {
      setExportProgress(percent);
    });
    return () => {
      if (unlisten) unlisten();
    };
  }, []);

  const handleSplit = () => {
    const clipInfo = getClipAtGlobalTime(globalCurrentTime);
    if (clipInfo) {
      console.log('Splitting at globalTime:', globalCurrentTime, 'clip:', clipInfo.clip.name, 'localTime:', clipInfo.localTime);
      
      if (activeClipId !== clipInfo.clip.id) {
        setActiveClip(clipInfo.clip.id);
      }
      
      splitClip(clipInfo.clip.id, clipInfo.localTime);
      bro.track('clip_split');
    } else if (activeClipId) {
      console.log('Falling back to activeClip for split');
      splitClip(activeClipId, currentTime);
      bro.track('clip_split');
    }
  };

  const handleDelete = () => {
    if (activeClipId) {
      removeClip(activeClipId);
      bro.track('clip_deleted');
    }
  };

  const handleGlobalVolumeChange = (volume: number) => {
    setGlobalVolume(volume);
    bro.track('global_volume_changed', { volume });
  };

  const runExport = async (clipsToExport: any[]) => {
    const outputPath = await api.saveFile();
    if (outputPath) {
      setIsExporting(true);
      setExportProgress(0);
      try {
        await api.exportVideo(clipsToExport, outputPath);
        bro.track('video_exported', { clips: clipsToExport.length });
        setNotification({ type: 'success', message: t('toolbar.exportSuccess') });
      } catch (error: any) {
        console.error('Export failed:', error);
        const detail = typeof error === 'string' ? error : error?.message || 'Unknown error';
        setNotification({ type: 'error', message: `${t('toolbar.exportError')}: ${detail}` });
      } finally {
        setIsExporting(false);
        setExportProgress(0);
      }
    }
  };

  const handleExportProject = () => {
    if (clips.length === 0) return;
    runExport(clips);
  };

  const handleExportClip = () => {
    if (!activeClip) return;
    runExport([activeClip]);
  };

  return (
    <div className="flex items-center justify-between w-full">
      <div className="flex items-center space-x-2">
        <button 
          onClick={handleSplit}
          disabled={!activeClipId || isExporting}
          className="flex items-center space-x-1 bg-accent/10 hover:bg-accent/20 text-accent px-3 py-1.5 rounded-lg text-xs font-medium disabled:opacity-50 disabled:cursor-not-allowed transition-colors" 
          title={t('common.split')}
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M14.121 14.121L19 19m-7-7l7-7m-7 7l-2.879 2.879M12 12L9.121 9.121m0 5.758a3 3 0 10-4.243 4.243 3 3 0 004.243-4.243zm0-5.758a3 3 0 10-4.243-4.243 3 3 0 004.243 4.243z"></path>
          </svg>
          <span>{t('common.split')}</span>
        </button>
        
        <button 
          onClick={handleDelete}
          disabled={!activeClipId || isExporting}
          className="flex items-center space-x-1 bg-red-500/10 hover:bg-red-500/20 text-red-400 px-3 py-1.5 rounded-lg text-xs font-medium disabled:opacity-50 disabled:cursor-not-allowed transition-colors" 
          title={t('common.delete')}
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"></path>
          </svg>
          <span>{t('common.delete')}</span>
        </button>
      </div>
      
      <div className="flex-1 flex justify-center">
         {isExporting && (
             <div className="flex items-center space-x-2 w-64">
                <div className="text-xs text-accent font-medium whitespace-nowrap">{t('toolbar.exporting')} {Math.round(exportProgress)}%</div>
                <div className="h-2 bg-bg-elevated rounded-full flex-1 overflow-hidden border border-border-primary">
                  <div 
                    className="h-full bg-accent transition-all duration-300"
                    style={{ width: `${Math.max(0, Math.min(100, exportProgress))}%` }}
                  />
                </div>
             </div>
         )}
      </div>

      <div className="flex items-center space-x-3">
        <div className="flex items-center space-x-2" title={t('toolbar.globalVolumeTitle')}>
          <svg className="w-4 h-4 text-text-secondary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z"></path>
          </svg>
          <input
            type="range"
            min="0"
            max="2"
            step="0.1"
            value={globalVolume}
            onChange={(e) => handleGlobalVolumeChange(parseFloat(e.target.value))}
            disabled={isExporting}
            className="w-20 h-1.5 bg-bg-elevated rounded-lg appearance-none cursor-pointer accent-accent disabled:opacity-50"
          />
          <span className="text-[10px] text-text-muted w-8 font-medium">{(globalVolume * 100).toFixed(0)}%</span>
        </div>
        
        <div className="w-px h-4 bg-border-primary"></div>
        
        <LanguageToggle />
        
        <div className="w-px h-4 bg-border-primary"></div>
        
        <ThemeToggle />
        
        <div className="w-px h-4 bg-border-primary"></div>
        
        <button 
          onClick={handleExportClip}
          disabled={!activeClip || isExporting}
          className="text-text-muted hover:text-text-primary text-xs font-medium uppercase transition disabled:opacity-50" 
          title={t('toolbar.exportClipTitle')}
        >
          {t('toolbar.exportClip')}
        </button>
        
        <div className="w-px h-4 bg-border-primary"></div>

        <button 
          onClick={handleExportProject}
          disabled={clips.length === 0 || isExporting}
          className="bg-accent hover:bg-accent-hover text-bg-primary px-3 py-1.5 rounded-lg text-xs font-bold transition disabled:opacity-50 disabled:bg-bg-elevated disabled:text-text-muted" 
          title={t('toolbar.exportProjectTitle')}
        >
           {t('toolbar.exportProject')}
        </button>
      </div>
    </div>
  );
};

export default Toolbar;
