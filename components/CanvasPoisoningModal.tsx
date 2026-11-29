// components/CanvasPoisoningModal.tsx

import React, { useState } from 'react';
import { Activity, Clock, Cpu, Database, MapPin, ShieldAlert, Tv, Type, Video } from 'lucide-react';
import { Modal } from './ui/Modal';
import { PoisoningTranslations } from './canvas-poisoning/types';

import { AllTab } from './canvas-poisoning/AllTab';
import { RenderAudioTab } from './canvas-poisoning/RenderAudioTab';
import { FontsTab } from './canvas-poisoning/FontsTab';
import { GeometryTab } from './canvas-poisoning/GeometryTab';
import { MediaTab } from './canvas-poisoning/MediaTab';
import { HardwareTab } from './canvas-poisoning/HardwareTab';
import { GeolocationTab } from './canvas-poisoning/GeolocationTab';
import { EnvironmentTab } from './canvas-poisoning/EnvironmentTab';
import { BaselineVaultPanel } from './canvas-poisoning/BaselineVaultPanel';

interface CanvasPoisoningModalProps {
  onClose: () => void;
  t: PoisoningTranslations;
}

type ModalViewKey =
  | 'all'
  | 'render_audio'
  | 'fonts'
  | 'geometry'
  | 'media'
  | 'hardware'
  | 'geolocation'
  | 'environment'
  | 'vault';

export const CanvasPoisoningModal: React.FC<CanvasPoisoningModalProps> = React.memo(({ onClose, t }) => {
  const [activeTab, setActiveTab] = useState<ModalViewKey>('all');
  const [visitedTabs, setVisitedTabs] = useState<Set<ModalViewKey>>(() => new Set(['all']));

  const handleSelectTab = (key: ModalViewKey) => {
    setActiveTab(key);
    setVisitedTabs((prev) => {
      if (prev.has(key)) return prev;
      const next = new Set(prev);
      next.add(key);
      return next;
    });
  };

  const tabs: { key: ModalViewKey; label: string; icon: React.ReactNode }[] = [
    { key: 'all', label: t.tab_all || 'Run All', icon: <Activity size={15} /> },
    { key: 'render_audio', label: t.tab_render_audio || 'Render & Audio', icon: <Tv size={15} /> },
    { key: 'fonts', label: t.tab_font_farbling || 'Fonts & Farbling', icon: <Type size={15} /> },
    { key: 'geometry', label: t.tab_geometry || 'Geometry & Layout', icon: <ShieldAlert size={15} /> },
    { key: 'media', label: t.tab_media || 'Media Devices', icon: <Video size={15} /> },
    { key: 'hardware', label: t.tab_hardware || 'Hardware Config', icon: <Cpu size={15} /> },
    { key: 'geolocation', label: t.tab_geolocation || 'Geolocation', icon: <MapPin size={15} /> },
    { key: 'environment', label: t.tab_environment || 'Environment & Timing', icon: <Clock size={15} /> }
  ];

  return (
    <Modal
      title={t.title || 'Noise & Poisoning Detection'}
      icon={<ShieldAlert size={22} className="text-indigo-500" />}
      onClose={onClose}
      size="4xl"
      fullHeight
      noPadding
    >
      {/* Navigation Header */}
      <div className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-700/80 shrink-0 px-2 sm:px-3">
        <div className="flex items-center overflow-x-auto scrollbar-hide gap-1">
          <div className="flex items-center shrink-0" role="tablist">
            {tabs.map((tab) => {
              const isActive = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => handleSelectTab(tab.key)}
                  className={`px-3 py-3 font-medium text-xs transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 border-b-2 ${
                    isActive
                      ? 'text-indigo-600 dark:text-indigo-400 border-indigo-600 dark:border-indigo-400 bg-white dark:bg-slate-800/80'
                      : 'text-slate-500 border-transparent hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => handleSelectTab('vault')}
            aria-pressed={activeTab === 'vault'}
            className={`sm:ml-auto ml-1 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 border ${
              activeTab === 'vault'
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700/70'
            }`}
          >
            <Database size={14} />
            <span>{t.vault_button || 'Baseline Vault'}</span>
          </button>
        </div>
      </div>

      {/* Scrollable Content */}
      <div className="p-4 sm:p-6 flex-1 overflow-y-auto custom-scrollbar bg-slate-50 dark:bg-slate-900/40">
        {visitedTabs.has('all') && (
          <div style={{ display: activeTab === 'all' ? 'block' : 'none' }}>
            <AllTab t={t} />
          </div>
        )}
        {visitedTabs.has('render_audio') && (
          <div style={{ display: activeTab === 'render_audio' ? 'block' : 'none' }}>
            <RenderAudioTab t={t} />
          </div>
        )}
        {visitedTabs.has('fonts') && (
          <div style={{ display: activeTab === 'fonts' ? 'block' : 'none' }}>
            <FontsTab t={t} />
          </div>
        )}
        {visitedTabs.has('geometry') && (
          <div style={{ display: activeTab === 'geometry' ? 'block' : 'none' }}>
            <GeometryTab t={t} />
          </div>
        )}
        {visitedTabs.has('media') && (
          <div style={{ display: activeTab === 'media' ? 'block' : 'none' }}>
            <MediaTab t={t} />
          </div>
        )}
        {visitedTabs.has('hardware') && (
          <div style={{ display: activeTab === 'hardware' ? 'block' : 'none' }}>
            <HardwareTab t={t} />
          </div>
        )}
        {visitedTabs.has('geolocation') && (
          <div style={{ display: activeTab === 'geolocation' ? 'block' : 'none' }}>
            <GeolocationTab t={t} />
          </div>
        )}
        {visitedTabs.has('environment') && (
          <div style={{ display: activeTab === 'environment' ? 'block' : 'none' }}>
            <EnvironmentTab t={t} />
          </div>
        )}
        {activeTab === 'vault' && <BaselineVaultPanel t={t} />}
      </div>
    </Modal>
  );
});

CanvasPoisoningModal.displayName = 'CanvasPoisoningModal';
export type { PoisoningTranslations };
