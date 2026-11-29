// components/canvas-poisoning/DiagnosticShared.tsx

import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileJson,
  FileText,
  Lock,
  RefreshCw,
  Search,
  ShieldAlert,
  Terminal
} from 'lucide-react';
import { Button } from '../ui/Button';
import { useToast } from '../../hooks/useToast';
import {
  DiagnosticResult,
  DiagnosticStatus,
  PoisoningTranslations,
  ProbeEvidence
} from './types';
import {
  buildPoisoningExportReport,
  formatReportAsJson,
  formatReportAsText,
  triggerReportDownload
} from './reportExport';
import { listSecureBaselines } from './secureBaseline';
import { getConfidenceLabel, getStatusLabel } from './utils';

export type StatusFilter = 'all' | DiagnosticStatus;

export const StatusLabel: React.FC<{
  status: DiagnosticStatus | 'idle' | 'running';
  t: PoisoningTranslations;
}> = ({ status, t }) => {
  if (status === 'poisoned') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-xs font-semibold whitespace-nowrap shrink-0">
        <AlertTriangle size={12} aria-hidden="true" />
        <span>{getStatusLabel(status, t)}</span>
      </span>
    );
  }
  if (status === 'restricted') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 text-xs font-semibold whitespace-nowrap shrink-0">
        <Lock size={12} aria-hidden="true" />
        <span>{getStatusLabel(status, t)}</span>
      </span>
    );
  }
  if (status === 'clean') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs font-semibold whitespace-nowrap shrink-0">
        <CheckCircle2 size={12} aria-hidden="true" />
        <span>{getStatusLabel(status, t)}</span>
      </span>
    );
  }
  if (status === 'running') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border border-indigo-200 dark:border-indigo-800/70 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 text-xs font-semibold whitespace-nowrap shrink-0">
        <RefreshCw size={12} className="animate-spin" aria-hidden="true" />
        <span>{getStatusLabel(status, t)}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-semibold whitespace-nowrap shrink-0">
      <span>{getStatusLabel(status, t)}</span>
    </span>
  );
};

export const ExportToolbar: React.FC<{
  modules: DiagnosticResult[];
  t: PoisoningTranslations;
  filenamePrefix?: string;
}> = ({ modules, t, filenamePrefix = 'browserscope-poisoning-report' }) => {
  const toast = useToast();
  const [copiedSummary, setCopiedSummary] = useState(false);

  const handleExport = async (format: 'json' | 'text') => {
    try {
      const vault = await listSecureBaselines();
      const report = buildPoisoningExportReport(modules, vault);
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      if (format === 'json') {
        triggerReportDownload(
          formatReportAsJson(report),
          `${filenamePrefix}-${stamp}.json`,
          'application/json'
        );
      } else {
        triggerReportDownload(
          formatReportAsText(report, t),
          `${filenamePrefix}-${stamp}.txt`,
          'text/plain;charset=utf-8'
        );
      }
      toast.success(t.export_success_toast || 'Diagnostic report exported.');
    } catch {
      toast.error('Failed to export diagnostic report.');
    }
  };

  const handleCopySummary = async () => {
    try {
      const vault = await listSecureBaselines();
      const report = buildPoisoningExportReport(modules, vault);
      const text = formatReportAsText(report, t);
      await navigator.clipboard.writeText(text);
      setCopiedSummary(true);
      toast.success(t.copy_summary_toast || 'Diagnostic summary copied to clipboard.');
      setTimeout(() => setCopiedSummary(false), 1800);
    } catch {
      toast.error('Clipboard permission unavailable.');
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={handleCopySummary}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60 transition-colors whitespace-nowrap shrink-0"
      >
        {copiedSummary ? <Check size={13} className="text-emerald-500" /> : <Copy size={13} />}
        <span>{copiedSummary ? (t.copied_label || 'Copied') : (t.copy_summary || 'Copy Summary')}</span>
      </button>
      <button
        type="button"
        onClick={() => handleExport('json')}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60 transition-colors whitespace-nowrap shrink-0"
      >
        <FileJson size={13} />
        <span>{t.export_json || 'Export JSON'}</span>
      </button>
      <button
        type="button"
        onClick={() => handleExport('text')}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60 transition-colors whitespace-nowrap shrink-0"
      >
        <FileText size={13} />
        <span>{t.export_text || 'Export Text'}</span>
      </button>
    </div>
  );
};

export const ProbeEvidenceMatrix: React.FC<{
  probes: ProbeEvidence[];
  selectedProbeId: string | null;
  onSelectProbe: (probe: ProbeEvidence) => void;
  filter: StatusFilter;
  onFilterChange: (f: StatusFilter) => void;
  t: PoisoningTranslations;
}> = ({ probes, selectedProbeId, onSelectProbe, filter, onFilterChange, t }) => {
  const counts = useMemo(() => {
    let clean = 0;
    let restricted = 0;
    let poisoned = 0;
    for (const p of probes) {
      if (p.status === 'clean') clean++;
      else if (p.status === 'restricted') restricted++;
      else poisoned++;
    }
    return { all: probes.length, clean, restricted, poisoned };
  }, [probes]);

  const filtered = useMemo(() => {
    if (filter === 'all') return probes;
    return probes.filter((p) => p.status === filter);
  }, [probes, filter]);

  const filterButtons: { key: StatusFilter; label: string; count: number }[] = [
    { key: 'all', label: t.evidence_filter_all || 'All', count: counts.all },
    { key: 'poisoned', label: t.evidence_filter_poisoned || 'Poisoned', count: counts.poisoned },
    { key: 'restricted', label: t.evidence_filter_restricted || 'Restricted', count: counts.restricted },
    { key: 'clean', label: t.evidence_filter_clean || 'Clean', count: counts.clean }
  ];

  const getMetricPreview = (probe: ProbeEvidence): string => {
    if (!probe.metrics) return '—';
    const entries = Object.entries(probe.metrics);
    if (entries.length === 0) return '—';
    const [k, v] = entries[0];
    return `${k}: ${String(v)}`;
  };

  return (
    <div className="bg-white dark:bg-slate-800/90 rounded-xl border border-slate-200 dark:border-slate-700/80 overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-700/80 flex flex-wrap items-center justify-between gap-2">
        <h5 className="text-xs font-semibold text-slate-800 dark:text-slate-100">
          {t.evidence_matrix_title || 'Probe Evidence Matrix'}
        </h5>
        <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-900/70">
          {filterButtons.map((btn) => (
            <button
              key={btn.key}
              type="button"
              onClick={() => onFilterChange(btn.key)}
              className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                filter === btn.key
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {btn.label} ({btn.count})
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
          {t.evidence_empty_filter || 'No probes match the selected filter.'}
        </div>
      ) : (
        <div className="divide-y divide-slate-100 dark:divide-slate-700/60">
          {filtered.map((probe) => {
            const isSelected = selectedProbeId === probe.id;
            return (
              <button
                key={probe.id}
                type="button"
                onClick={() => onSelectProbe(probe)}
                className={`w-full text-left px-4 py-3 flex items-center justify-between gap-3 transition-colors ${
                  isSelected
                    ? 'bg-indigo-50/70 dark:bg-indigo-950/30'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/70'
                }`}
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                      {probe.label}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {probe.detail}
                  </p>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <span className="hidden sm:inline-block text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 max-w-[140px] truncate">
                    {getMetricPreview(probe)}
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                    {getConfidenceLabel(probe.confidence, t)}
                  </span>
                  <StatusLabel status={probe.status} t={t} />
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const InspectorTerminalPanel: React.FC<{
  title: string;
  selectedProbe: ProbeEvidence | null;
  logs: string[];
  t: PoisoningTranslations;
  heightClass?: string;
}> = ({ title, selectedProbe, logs, t, heightClass = 'h-[430px]' }) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedLogs, setCopiedLogs] = useState(false);

  const filteredLogs = useMemo(() => {
    if (!searchQuery.trim()) return logs;
    const q = searchQuery.toLowerCase();
    return logs.filter((line) => line.toLowerCase().includes(q));
  }, [logs, searchQuery]);

  const handleCopyLogs = async () => {
    try {
      await navigator.clipboard.writeText(logs.join('\n'));
      setCopiedLogs(true);
      setTimeout(() => setCopiedLogs(false), 1800);
    } catch {
      // Ignore
    }
  };

  return (
    <div className={`bg-slate-950 text-slate-200 rounded-xl border border-slate-800 overflow-hidden flex flex-col ${heightClass}`}>
      <div className="bg-slate-900 px-4 py-2.5 border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Terminal size={14} className="text-indigo-400 shrink-0" />
          <span className="text-slate-300 font-mono text-xs font-semibold truncate">
            {t.logs_label || 'Logs:'} {title}
          </span>
        </div>
        <button
          type="button"
          onClick={handleCopyLogs}
          disabled={logs.length === 0}
          className="px-2 py-1 rounded-md hover:bg-slate-800 text-slate-400 hover:text-slate-100 disabled:opacity-40 transition-colors flex items-center gap-1 text-[11px] font-mono shrink-0"
        >
          {copiedLogs ? (
            <>
              <Check size={12} className="text-emerald-400" />
              <span className="text-emerald-400">{t.copied_label || 'Copied'}</span>
            </>
          ) : (
            <>
              <Copy size={12} />
              <span>{t.copy_label || 'Copy'}</span>
            </>
          )}
        </button>
      </div>

      {selectedProbe && (
        <div className="px-4 py-3 border-b border-slate-800 bg-slate-900/50 space-y-2 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-100 truncate">
              {selectedProbe.label}
            </span>
            <span className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
              {selectedProbe.status.toUpperCase()} · {getConfidenceLabel(selectedProbe.confidence, t)}
            </span>
          </div>
          <p className="text-[11px] text-slate-400 leading-relaxed">
            {selectedProbe.detail}
          </p>
          {selectedProbe.metrics && Object.keys(selectedProbe.metrics).length > 0 && (
            <div className="grid grid-cols-2 gap-x-3 gap-y-1 pt-1 text-[11px] font-mono tabular-nums">
              {Object.entries(selectedProbe.metrics).map(([k, v]) => (
                <div key={k} className="flex items-center justify-between gap-2 text-slate-400 min-w-0">
                  <span className="truncate text-slate-500">{k}</span>
                  <span className="text-slate-200 truncate">{String(v)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="bg-slate-900/40 px-3 py-2 border-b border-slate-800/80 flex items-center gap-2 shrink-0">
        <Search size={13} className="text-slate-500 shrink-0" />
        <input
          type="text"
          placeholder={t.filter_placeholder || 'Filter log lines...'}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="bg-transparent border-none outline-none focus:ring-0 text-xs font-mono text-slate-300 w-full placeholder-slate-600"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            className="text-[10px] bg-slate-800 hover:bg-slate-700 px-1.5 py-0.5 rounded text-slate-400 hover:text-white shrink-0"
          >
            {t.clear_label || 'Clear'}
          </button>
        )}
      </div>

      <div className="p-3.5 font-mono text-[11px] overflow-y-auto space-y-1.5 flex-1 select-all">
        {filteredLogs.length > 0 ? (
          filteredLogs.map((line, index) => (
            <div
              key={index}
              className={`whitespace-pre-wrap leading-relaxed ${
                line.includes('❌')
                  ? 'text-rose-400'
                  : line.includes('✅')
                    ? 'text-emerald-400'
                    : line.includes('⚠️')
                      ? 'text-amber-400'
                      : 'text-slate-300'
              }`}
            >
              {line}
            </div>
          ))
        ) : (
          <div className="text-slate-500 text-center py-8 font-sans text-xs">
            {logs.length === 0
              ? t.waiting || 'Waiting to start test...'
              : (t.no_matching_logs || 'No matching logs found for "{query}"').replace('{query}', searchQuery)}
          </div>
        )}
      </div>
    </div>
  );
};

interface ModuleWorkbenchProps {
  title: string;
  description: string;
  runButtonLabel: string;
  status: 'idle' | 'running' | DiagnosticStatus;
  progress: number;
  result: DiagnosticResult | null;
  logs: string[];
  onRun: () => void;
  t: PoisoningTranslations;
  extraPreview?: React.ReactNode;
}

export const ModuleWorkbench: React.FC<ModuleWorkbenchProps> = ({
  title,
  description,
  runButtonLabel,
  status,
  progress,
  result,
  logs,
  onRun,
  t,
  extraPreview
}) => {
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [selectedProbeId, setSelectedProbeId] = useState<string | null>(null);

  const probes = useMemo(() => result?.probes || [], [result]);
  const selectedProbe = useMemo(() => {
    if (probes.length === 0) return null;
    return probes.find((p) => p.id === selectedProbeId) || probes[0];
  }, [probes, selectedProbeId]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slate-800/90 p-4 rounded-xl border border-slate-200 dark:border-slate-700/80">
        <div className="flex items-start gap-3 min-w-0">
          <ShieldAlert className="text-indigo-500 shrink-0 mt-0.5" size={20} />
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h4>
              <StatusLabel status={status} t={t} />
              {result && (
                <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {getConfidenceLabel(result.confidence, t)} · {result.durationMs}ms
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">{description}</p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            onClick={onRun}
            disabled={status === 'running'}
            leftIcon={status === 'running' ? <RefreshCw size={14} className="animate-spin" /> : <Activity size={14} />}
          >
            {status === 'running' ? `${t.testing || 'Testing'} (${progress}%)` : runButtonLabel}
          </Button>
        </div>
      </div>

      {status === 'running' && (
        <div className="w-full bg-slate-200 dark:bg-slate-700 h-2 rounded-full overflow-hidden">
          <div
            className="bg-indigo-600 dark:bg-indigo-500 h-full transition-all duration-200"
            style={{ width: `${progress}%` }}
          />
        </div>
      )}

      {extraPreview}

      {result && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-600 dark:text-slate-300 tabular-nums flex items-center gap-2">
            <Download size={13} className="text-slate-400" />
            <span>{title}</span>
          </div>
          <ExportToolbar modules={[result]} t={t} filenamePrefix={`browserscope-${result.module}`} />
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-7">
          {probes.length > 0 ? (
            <ProbeEvidenceMatrix
              probes={probes}
              selectedProbeId={selectedProbe?.id || null}
              onSelectProbe={(p) => setSelectedProbeId(p.id)}
              filter={filter}
              onFilterChange={setFilter}
              t={t}
            />
          ) : (
            <div className="bg-white dark:bg-slate-800/80 rounded-xl border border-slate-200 dark:border-slate-700/80 p-8 text-center space-y-2">
              <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                {t.waiting || 'Waiting to start test...'}
              </p>
              <p className="text-[11px] text-slate-400 dark:text-slate-500">
                {description}
              </p>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 lg:sticky lg:top-2">
          <InspectorTerminalPanel
            title={title}
            selectedProbe={selectedProbe}
            logs={logs}
            t={t}
            heightClass="h-[380px]"
          />
        </div>
      </div>
    </div>
  );
};
