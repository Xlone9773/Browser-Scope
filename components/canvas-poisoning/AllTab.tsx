// components/canvas-poisoning/AllTab.tsx

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Clock,
  Cpu,
  MapPin,
  Play,
  RefreshCw,
  ShieldAlert,
  Terminal,
  Tv,
  Type,
  Video
} from 'lucide-react';
import { Button } from '../ui/Button';
import {
  ExportToolbar,
  InspectorTerminalPanel,
  ProbeEvidenceMatrix,
  StatusFilter,
  StatusLabel
} from './DiagnosticShared';
import {
  runEnvironmentTimingDiagnostic,
  runFontDiagnostic,
  runGeometryDiagnostic,
  runGeolocationDiagnostic,
  runHardwareDiagnostic,
  runMediaDiagnostic,
  runRenderAudioDiagnostic
} from './diagnostics';
import {
  DiagnosticModuleKey,
  DiagnosticResult,
  PoisoningTranslations,
  ProbeEvidence
} from './types';
import { computeGlobalShieldVerdict, getConfidenceLabel } from './utils';

interface AllTabProps {
  t: PoisoningTranslations;
}

type AllResultsMap = Record<DiagnosticModuleKey, DiagnosticResult>;

const MODULE_ORDER: DiagnosticModuleKey[] = [
  'render_audio',
  'fonts',
  'geometry',
  'media',
  'hardware',
  'geolocation',
  'environment'
];

export const AllTab: React.FC<AllTabProps> = React.memo(({ t }) => {
  const [status, setStatus] = useState<'idle' | 'running' | 'completed'>(() => {
    try {
      const val = sessionStorage.getItem('browserscope_poisoning_all_status');
      if (val === 'running') return 'idle';
      return (val as 'idle' | 'completed') || 'idle';
    } catch {
      return 'idle';
    }
  });
  const [activeStep, setActiveStep] = useState<number>(() => {
    try {
      const val = sessionStorage.getItem('browserscope_poisoning_all_activeStep');
      return val ? parseInt(val, 10) : 0;
    } catch {
      return 0;
    }
  });
  const [currentModuleText, setCurrentModuleText] = useState<string>(() => {
    try {
      return sessionStorage.getItem('browserscope_poisoning_all_currentModuleText') || '';
    } catch {
      return '';
    }
  });
  const [globalProgress, setGlobalProgress] = useState<number>(() => {
    try {
      const val = sessionStorage.getItem('browserscope_poisoning_all_globalProgress');
      return val ? parseInt(val, 10) : 0;
    } catch {
      return 0;
    }
  });
  const [runningLogs, setRunningLogs] = useState<string[]>(() => {
    try {
      const val = sessionStorage.getItem('browserscope_poisoning_all_runningLogs');
      return val ? JSON.parse(val) : [];
    } catch {
      return [];
    }
  });
  const [results, setResults] = useState<AllResultsMap | null>(() => {
    try {
      const val = sessionStorage.getItem('browserscope_poisoning_all_results_v2');
      return val ? JSON.parse(val) : null;
    } catch {
      return null;
    }
  });
  const [selectedModule, setSelectedModule] = useState<DiagnosticModuleKey>('render_audio');
  const [selectedProbe, setSelectedProbe] = useState<ProbeEvidence | null>(null);
  const [moduleFilter, setModuleFilter] = useState<StatusFilter>('all');
  const [probeFilter, setProbeFilter] = useState<StatusFilter>('all');

  const logContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      sessionStorage.setItem('browserscope_poisoning_all_status', status);
      sessionStorage.setItem('browserscope_poisoning_all_activeStep', String(activeStep));
      sessionStorage.setItem('browserscope_poisoning_all_currentModuleText', currentModuleText);
      sessionStorage.setItem('browserscope_poisoning_all_globalProgress', String(globalProgress));
      sessionStorage.setItem('browserscope_poisoning_all_runningLogs', JSON.stringify(runningLogs));
      sessionStorage.setItem('browserscope_poisoning_all_results_v2', results ? JSON.stringify(results) : '');
    } catch (e) {
      console.error(e);
    }
  }, [status, activeStep, currentModuleText, globalProgress, runningLogs, results]);

  const moduleMeta: Record<DiagnosticModuleKey, { title: string; icon: React.ReactNode }> = useMemo(
    () => ({
      render_audio: { title: t.tab_render_audio || 'Render & Audio', icon: <Tv size={17} className="text-indigo-500" /> },
      fonts: { title: t.tab_font_farbling || 'Fonts & Farbling', icon: <Type size={17} className="text-amber-500" /> },
      geometry: { title: t.tab_geometry || 'Geometry & Layout', icon: <ShieldAlert size={17} className="text-rose-500" /> },
      media: { title: t.tab_media || 'Media Devices', icon: <Video size={17} className="text-emerald-500" /> },
      hardware: { title: t.tab_hardware || 'Hardware Config', icon: <Cpu size={17} className="text-blue-500" /> },
      geolocation: { title: t.tab_geolocation || 'Geolocation', icon: <MapPin size={17} className="text-indigo-500" /> },
      environment: { title: t.tab_environment || 'Environment & Timing', icon: <Clock size={17} className="text-teal-500" /> }
    }),
    [t]
  );

  const addGlobalLog = useCallback((msg: string) => {
    setRunningLogs((prev) => {
      const updated = [...prev, msg];
      setTimeout(() => {
        if (logContainerRef.current) {
          logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
        }
      }, 0);
      return updated;
    });
  }, []);

  const runAllDiagnostics = async () => {
    setStatus('running');
    setGlobalProgress(0);
    setRunningLogs([]);
    setResults(null);
    setSelectedProbe(null);

    const totalSteps = 7;
    const stepConfigs: {
      key: DiagnosticModuleKey;
      label: string;
      runner: (onLog: (m: string) => void, onProgress: (p: number) => void) => Promise<DiagnosticResult>;
    }[] = [
      {
        key: 'render_audio',
        label: moduleMeta.render_audio.title,
        runner: (l, p) => runRenderAudioDiagnostic(t, l, p, null, null)
      },
      {
        key: 'fonts',
        label: moduleMeta.fonts.title,
        runner: (l, p) => runFontDiagnostic(t, l, p)
      },
      {
        key: 'geometry',
        label: moduleMeta.geometry.title,
        runner: (l, p) => runGeometryDiagnostic(t, l, p)
      },
      {
        key: 'media',
        label: moduleMeta.media.title,
        runner: (l, p) => runMediaDiagnostic(t, l, p)
      },
      {
        key: 'hardware',
        label: moduleMeta.hardware.title,
        runner: (l, p) => runHardwareDiagnostic(t, l, p)
      },
      {
        key: 'geolocation',
        label: moduleMeta.geolocation.title,
        runner: (l, p) => runGeolocationDiagnostic(t, l, p)
      },
      {
        key: 'environment',
        label: moduleMeta.environment.title,
        runner: (l, p) => runEnvironmentTimingDiagnostic(t, l, p)
      }
    ];

    const compiled = {} as AllResultsMap;
    for (let idx = 0; idx < stepConfigs.length; idx++) {
      const step = stepConfigs[idx];
      const basePct = Math.floor((idx / totalSteps) * 100);
      const spanPct = Math.floor(100 / totalSteps);
      setActiveStep(idx + 1);
      setCurrentModuleText(step.label);
      addGlobalLog(`[${idx + 1}/${totalSteps}] ${step.label}`);
      await new Promise<void>((resolve) => setTimeout(resolve, 60));

      const modResult = await step.runner(
        (m) => addGlobalLog(`  [${step.key}] ${m}`),
        (p) => setGlobalProgress(Math.min(99, basePct + Math.floor((p / 100) * spanPct)))
      );
      compiled[step.key] = modResult;
    }

    setGlobalProgress(100);
    setResults(compiled);
    const firstAnomaly = MODULE_ORDER.find((k) => compiled[k].status === 'poisoned')
      || MODULE_ORDER.find((k) => compiled[k].status === 'restricted')
      || 'render_audio';
    setSelectedModule(firstAnomaly);
    setSelectedProbe(compiled[firstAnomaly].probes[0] || null);
    setStatus('completed');
  };

  const modulesList = useMemo(() => {
    if (!results) return [];
    return MODULE_ORDER.map((k) => results[k]).filter(Boolean);
  }, [results]);

  const globalVerdict = useMemo(() => {
    if (modulesList.length === 0) return null;
    return computeGlobalShieldVerdict(modulesList);
  }, [modulesList]);

  const filteredModules = useMemo(() => {
    if (moduleFilter === 'all') return modulesList;
    return modulesList.filter((m) => m.status === moduleFilter);
  }, [modulesList, moduleFilter]);

  const currentModuleResult = results?.[selectedModule] || null;
  const activeProbe = useMemo(() => {
    if (!currentModuleResult) return null;
    if (selectedProbe && selectedProbe.module === currentModuleResult.module) {
      return selectedProbe;
    }
    return currentModuleResult.probes[0] || null;
  }, [currentModuleResult, selectedProbe]);

  const bannerTheme = useMemo(() => {
    if (!globalVerdict) return '';
    if (globalVerdict.overallStatus === 'poisoned') {
      return 'border-rose-200 dark:border-rose-800/70 bg-rose-50/70 dark:bg-rose-950/30 text-rose-900 dark:text-rose-100';
    }
    if (globalVerdict.overallStatus === 'restricted') {
      return 'border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30 text-amber-900 dark:text-amber-100';
    }
    return 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-100';
  }, [globalVerdict]);

  const verdictHeadline = useMemo(() => {
    if (!globalVerdict) return '';
    if (globalVerdict.shieldLevel === 'HIGH') return t.shield_high || 'Anti-Fingerprint Shield Active';
    if (globalVerdict.overallStatus === 'poisoned') return t.shield_medium || 'Privacy Protection / Tampering Detected';
    if (globalVerdict.overallStatus === 'restricted') return t.shield_restricted || 'Partially Restricted Environment';
    return t.status_clean_env || 'Clean Environment';
  }, [globalVerdict, t]);

  return (
    <div className="space-y-5">
      {/* Header Control Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-slate-800/90 p-5 rounded-xl border border-slate-200 dark:border-slate-700/80">
        <div className="space-y-1 max-w-2xl">
          <h3 className="text-base font-semibold tracking-tight text-slate-900 dark:text-white">
            {t.all_detection_title || 'Full-Stack Noise, Poisoning & Consistency Diagnostics'}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            {t.all_detection_desc ||
              'Runs all seven forensic modules: Canvas/WebGL2 LSB & Audio, Font Farbling, 3D DOMRect Geometry, Media Devices, Hardware Worker Scaling, Geolocation, and Timing/Timezone/Cross-Context consistency.'}
          </p>
        </div>
        <div className="shrink-0 flex items-center">
          {status !== 'running' ? (
            <Button
              variant="primary"
              size="lg"
              onClick={() => void runAllDiagnostics()}
              leftIcon={<Play size={15} className="fill-current" />}
            >
              {t.run_all_tests || 'Run All Diagnostics'}
            </Button>
          ) : (
            <div className="flex items-center gap-2 bg-slate-100 dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 font-medium px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 whitespace-nowrap">
              <RefreshCw size={15} className="animate-spin" />
              <span className="text-xs font-mono tabular-nums">
                {(t.testing_all_steps || 'Running ({activeStep}/{totalSteps})')
                  .replace('{activeStep}', String(activeStep))
                  .replace('{totalSteps}', '7')}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* IDLE VIEW */}
      {status === 'idle' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {MODULE_ORDER.map((key) => {
            const m = moduleMeta[key];
            return (
              <div
                key={key}
                className="bg-white dark:bg-slate-800/80 p-4 rounded-xl border border-slate-200 dark:border-slate-700/70 flex items-center gap-3"
              >
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-100 dark:border-slate-700/60 shrink-0">
                  {m.icon}
                </div>
                <div className="min-w-0">
                  <span className="block text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                    {m.title}
                  </span>
                  <span className="block text-[11px] text-slate-400 dark:text-slate-500">
                    {t.status_pending || 'Pending Scan'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* RUNNING VIEW */}
      {status === 'running' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-800/90 p-5 rounded-xl border border-slate-200 dark:border-slate-700/80 space-y-3">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <Activity size={18} className="text-indigo-500 shrink-0" />
                <div className="min-w-0">
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                    {(t.testing_all_steps || 'Running integrated diagnostics... ({activeStep}/{totalSteps})')
                      .replace('{activeStep}', String(activeStep))
                      .replace('{totalSteps}', '7')}
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {t.currently_scanning || 'Currently scanning:'}{' '}
                    <span className="text-indigo-600 dark:text-indigo-400 font-medium">{currentModuleText}</span>
                  </p>
                </div>
              </div>
              <span className="text-xl font-bold text-indigo-600 dark:text-indigo-400 font-mono tabular-nums shrink-0">
                {globalProgress}%
              </span>
            </div>
            <div className="w-full bg-slate-200 dark:bg-slate-700 h-2.5 rounded-full overflow-hidden">
              <div
                className="bg-indigo-600 dark:bg-indigo-500 h-full transition-all duration-200"
                style={{ width: `${globalProgress}%` }}
              />
            </div>
          </div>

          <div className="bg-slate-950 text-slate-200 rounded-xl border border-slate-800 overflow-hidden flex flex-col h-72">
            <div className="bg-slate-900 px-4 py-2.5 border-b border-slate-800 flex items-center gap-2 text-slate-400 text-xs font-mono font-semibold">
              <Terminal size={14} className="text-indigo-400" />
              <span>{t.diagnostic_core_logs || 'Diagnostic Core Logs'}</span>
            </div>
            <div ref={logContainerRef} className="p-4 font-mono text-[11px] overflow-y-auto space-y-1.5 flex-1 select-all">
              {runningLogs.map((log, index) => (
                <div
                  key={index}
                  className={`whitespace-pre-wrap leading-relaxed ${
                    log.includes('❌')
                      ? 'text-rose-400'
                      : log.includes('✅')
                        ? 'text-emerald-400'
                        : log.includes('⚠️')
                          ? 'text-amber-400'
                          : 'text-slate-300'
                  }`}
                >
                  {log}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* COMPLETED WORKBENCH */}
      {status === 'completed' && results && globalVerdict && (
        <div className="space-y-4">
          {/* Global Verdict Banner */}
          <div className={`p-5 rounded-xl border flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${bannerTheme}`}>
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium opacity-85 tabular-nums">
                <span>{t.diagnostic_outcome || 'Diagnostic Outcome'}</span>
                <span aria-hidden="true">·</span>
                <span>
                  {t.confidence_label || 'Confidence'}: {getConfidenceLabel(globalVerdict.confidence, t)}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {t.level_label || 'Shield'}: {globalVerdict.shieldLevel}
                </span>
              </div>
              <h4 className="text-base font-bold tracking-tight">{verdictHeadline}</h4>
              <p className="text-xs opacity-90 font-mono tabular-nums">
                {(t.summary_counts_msg || '{poisoned} poisoned · {restricted} restricted · {clean} clean (7 modules)')
                  .replace('{poisoned}', String(globalVerdict.counts.poisoned))
                  .replace('{restricted}', String(globalVerdict.counts.restricted))
                  .replace('{clean}', String(globalVerdict.counts.clean))}
              </p>
            </div>
            <ExportToolbar modules={modulesList} t={t} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* Left Column: Modules + Active Probe Evidence Matrix */}
            <div className="lg:col-span-7 space-y-4">
              <div className="bg-white dark:bg-slate-800/90 rounded-xl border border-slate-200 dark:border-slate-700/80 overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-700/80 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                    {t.all_test_summary_title || 'Module Overview'}
                  </span>
                  <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-900/70">
                    {(['all', 'poisoned', 'restricted', 'clean'] as StatusFilter[]).map((key) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setModuleFilter(key)}
                        className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                          moduleFilter === key
                            ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        {key === 'all'
                          ? t.evidence_filter_all || 'All'
                          : key === 'poisoned'
                            ? t.evidence_filter_poisoned || 'Poisoned'
                            : key === 'restricted'
                              ? t.evidence_filter_restricted || 'Restricted'
                              : t.evidence_filter_clean || 'Clean'}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredModules.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    {t.evidence_empty_filter || 'No modules match the selected filter.'}
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-700/60">
                    {filteredModules.map((mod) => {
                      const meta = moduleMeta[mod.module];
                      const isSelected = selectedModule === mod.module;
                      return (
                        <button
                          key={mod.module}
                          type="button"
                          onClick={() => {
                            setSelectedModule(mod.module);
                            setSelectedProbe(mod.probes[0] || null);
                            setProbeFilter('all');
                          }}
                          className={`w-full text-left px-4 py-3 flex items-center justify-between gap-3 transition-colors ${
                            isSelected
                              ? 'bg-indigo-50/70 dark:bg-indigo-950/30'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/70'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-100 dark:border-slate-700/60 shrink-0">
                              {meta.icon}
                            </div>
                            <div className="min-w-0">
                              <span className="block text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                                {meta.title}
                              </span>
                              <span className="block text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums truncate">
                                {mod.probes.length} probes · {getConfidenceLabel(mod.confidence, t)} · {mod.durationMs}ms
                              </span>
                            </div>
                          </div>
                          <StatusLabel status={mod.status} t={t} />
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {currentModuleResult && (
                <ProbeEvidenceMatrix
                  probes={currentModuleResult.probes}
                  selectedProbeId={activeProbe?.id || null}
                  onSelectProbe={(p) => setSelectedProbe(p)}
                  filter={probeFilter}
                  onFilterChange={setProbeFilter}
                  t={t}
                />
              )}
            </div>

            {/* Right Column: Sticky Evidence & Telemetry Log Inspector */}
            <div className="lg:col-span-5 lg:sticky lg:top-2">
              <InspectorTerminalPanel
                title={moduleMeta[selectedModule]?.title || selectedModule}
                selectedProbe={activeProbe}
                logs={currentModuleResult?.logs || []}
                t={t}
                heightClass="h-[520px]"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
});

AllTab.displayName = 'AllTab';
