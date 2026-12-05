import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  Check,
  Copy,
  Cpu,
  Download,
  Fingerprint,
  Globe,
  Layers,
  Monitor,
  RotateCcw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Wifi,
  Wrench,
} from 'lucide-react';
import { FingerprintScore, ScoreCategory, ScorePriority } from '../types';
import { Modal } from './ui/Modal';
import { Button } from './ui/Button';
import { Translation } from '../utils/i18n/types';
import {
  buildScoreJsonReport,
  buildScoreTextReport,
  formatFactorValue,
  getAdjustmentText,
  getFactorDescription,
  getFactorLabel,
  getFactorRemediation,
  getLocalizedRating,
  inferFactorPriority,
  inferFactorStatus,
  ScoreCategoryFilter,
  ScoreSortMode,
  ScoreStatusFilter,
  sortAndFilterFactors,
} from '../services/scoreFormatting';

interface ScoreModalProps {
  scoreData: FingerprintScore;
  onClose: () => void;
  t: Translation['scoreModal'];
  lang?: string;
  onOpenPoisoning?: () => void;
}

const DEFAULT_WEIGHTS: Record<ScoreCategory, number> = {
  browser: 0.35,
  hardware: 0.25,
  network: 0.15,
  media: 0.15,
  screen: 0.10,
};

const CATEGORY_ORDER: ScoreCategory[] = ['browser', 'hardware', 'network', 'media', 'screen'];

export const ScoreModal: React.FC<ScoreModalProps> = ({
  scoreData,
  onClose,
  t,
  lang,
  onOpenPoisoning,
}) => {
  const [categoryFilter, setCategoryFilter] = useState<ScoreCategoryFilter>('all');
  const [statusFilter, setStatusFilter] = useState<ScoreStatusFilter>('all');
  const [sortBy, setSortBy] = useState<ScoreSortMode>('priority');
  const [copiedReport, setCopiedReport] = useState(false);

  const weights = scoreData.weights ?? DEFAULT_WEIGHTS;
  const baseScore = scoreData.baseScore ?? scoreData.totalScore;
  const protectionCredit = scoreData.protectionCredit ?? 0;
  const consistencyPenalty = scoreData.consistencyPenalty ?? 0;
  const consistencyStatus = scoreData.consistencyStatus ?? 'consistent';
  const adjustments = scoreData.adjustments ?? [];

  const summaryStats = useMemo(() => {
    if (scoreData.summaryStats) return scoreData.summaryStats;
    const exposedCount = scoreData.factors.filter((f) => inferFactorStatus(f) === 'exposed').length;
    const protectedCount = scoreData.factors.filter((f) => inferFactorStatus(f) === 'protected').length;
    const anomalyCount = scoreData.factors.filter((f) => inferFactorStatus(f) === 'anomaly').length;
    return {
      totalSignals: scoreData.factors.length,
      exposedCount,
      protectedCount,
      anomalyCount,
      configurableCount: scoreData.factors.filter(
        (f) =>
          (inferFactorStatus(f) === 'exposed' || inferFactorStatus(f) === 'anomaly') &&
          (f.actionability === 'configurable' || f.actionability === 'browser_setting')
      ).length,
    };
  }, [scoreData]);

  const categoryCounts = useMemo(() => {
    const counts: Record<ScoreCategoryFilter, number> = {
      all: scoreData.factors.length,
      browser: 0,
      hardware: 0,
      network: 0,
      media: 0,
      screen: 0,
    };
    for (const factor of scoreData.factors) {
      counts[factor.category] = (counts[factor.category] || 0) + 1;
    }
    return counts;
  }, [scoreData.factors]);

  const filteredFactors = useMemo(
    () =>
      sortAndFilterFactors(scoreData.factors, {
        categoryFilter,
        statusFilter,
        sortBy,
      }),
    [scoreData.factors, categoryFilter, statusFilter, sortBy]
  );

  const topMitigations = useMemo(() => {
    return sortAndFilterFactors(scoreData.factors, { sortBy: 'priority' })
      .filter((f) => {
        const status = inferFactorStatus(f);
        const prio = inferFactorPriority(f);
        return (
          (status === 'exposed' || status === 'anomaly') &&
          (prio === 'P0' || prio === 'P1') &&
          Boolean(getFactorRemediation(f.remediationKey, t))
        );
      })
      .slice(0, 3);
  }, [scoreData.factors, t]);

  const getScoreColor = (score: number) => {
    if (score >= 75) return 'text-red-600 dark:text-red-400';
    if (score >= 50) return 'text-orange-600 dark:text-orange-400';
    if (score >= 25) return 'text-amber-600 dark:text-amber-400';
    return 'text-emerald-600 dark:text-emerald-400';
  };

  const getScoreBarBg = (ratioPct: number) => {
    if (ratioPct >= 75) return 'bg-red-500 dark:bg-red-400';
    if (ratioPct >= 50) return 'bg-orange-500 dark:bg-orange-400';
    if (ratioPct >= 25) return 'bg-amber-500 dark:bg-amber-400';
    return 'bg-emerald-500 dark:bg-emerald-400';
  };

  const renderCategoryIcon = (category: ScoreCategory, size = 15) => {
    switch (category) {
      case 'hardware':
        return <Cpu size={size} />;
      case 'browser':
        return <Globe size={size} />;
      case 'network':
        return <Wifi size={size} />;
      case 'media':
        return <Layers size={size} />;
      case 'screen':
        return <Monitor size={size} />;
    }
  };

  const getPriorityBadgeStyle = (priority: ScorePriority) => {
    switch (priority) {
      case 'P0':
        return 'text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-800/80';
      case 'P1':
        return 'text-orange-700 dark:text-orange-300 bg-orange-50 dark:bg-orange-950/50 border-orange-200 dark:border-orange-800/80';
      case 'P2':
        return 'text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800/80';
      case 'P3':
        return 'text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-700/60 border-slate-200 dark:border-slate-600';
      case 'safe':
        return 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800/80';
    }
  };

  const getStatusDisplay = (status: ReturnType<typeof inferFactorStatus>) => {
    const label = t.statuses?.[status] || status;
    switch (status) {
      case 'anomaly':
        return {
          label,
          icon: <AlertTriangle size={12} className="shrink-0" />,
          className: 'text-red-700 dark:text-red-300',
        };
      case 'exposed':
        return {
          label,
          icon: <ShieldAlert size={12} className="shrink-0" />,
          className: 'text-amber-700 dark:text-amber-300',
        };
      case 'protected':
        return {
          label,
          icon: <ShieldCheck size={12} className="shrink-0" />,
          className: 'text-emerald-700 dark:text-emerald-300',
        };
      default:
        return {
          label,
          icon: <Shield size={12} className="shrink-0" />,
          className: 'text-slate-600 dark:text-slate-300',
        };
    }
  };

  const getConsistencyMeta = () => {
    if (consistencyStatus === 'spoofing_suspected') {
      return {
        label: t.spoofing_suspected_badge,
        icon: <AlertTriangle size={14} className="shrink-0 text-red-600 dark:text-red-400" />,
        className:
          'text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800/80',
      };
    }
    if (consistencyStatus === 'minor_mismatch') {
      return {
        label: t.minor_mismatch_badge,
        icon: <ShieldAlert size={14} className="shrink-0 text-amber-600 dark:text-amber-400" />,
        className:
          'text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/80',
      };
    }
    return {
      label: t.consistent_badge,
      icon: <ShieldCheck size={14} className="shrink-0 text-emerald-600 dark:text-emerald-400" />,
      className:
        'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/80',
    };
  };

  const handleCopyReport = async () => {
    const text = buildScoreTextReport(scoreData, t, lang);
    let copied = false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        copied = true;
      }
    } catch {
      copied = false;
    }

    if (!copied) {
      try {
        const el = document.createElement('textarea');
        el.value = text;
        el.setAttribute('readonly', 'true');
        el.style.position = 'fixed';
        el.style.left = '-9999px';
        document.body.appendChild(el);
        el.select();
        copied = document.execCommand('copy');
        document.body.removeChild(el);
      } catch {
        copied = false;
      }
    }

    if (copied) {
      setCopiedReport(true);
      window.setTimeout(() => setCopiedReport(false), 2000);
    }
  };

  const handleExportJson = () => {
    const report = buildScoreJsonReport(scoreData, t, lang);
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `browserscope-fingerprint-score-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const resetFilters = () => {
    setCategoryFilter('all');
    setStatusFilter('all');
  };

  // --- SVG Radar Chart Logic ---
  const size = 156;
  const center = size / 2;
  const radius = 50;
  const levels = 3;

  const axes = [
    { key: 'hardware' as const, label: t.categories?.hardware || 'Hardware', score: scoreData.categoryScores.hardware },
    { key: 'browser' as const, label: t.categories?.browser || 'Browser', score: scoreData.categoryScores.browser },
    { key: 'network' as const, label: t.categories?.network || 'Network', score: scoreData.categoryScores.network },
    { key: 'media' as const, label: t.categories?.media || 'Media', score: scoreData.categoryScores.media },
    { key: 'screen' as const, label: t.categories?.screen || 'Screen', score: scoreData.categoryScores.screen },
  ];

  const totalAxes = axes.length;
  const angleSlice = (Math.PI * 2) / totalAxes;

  const points = axes
    .map((axis, i) => {
      const value = axis.score / 100;
      const angle = angleSlice * i - Math.PI / 2;
      const x = center + radius * value * Math.cos(angle);
      const y = center + radius * value * Math.sin(angle);
      return `${x},${y}`;
    })
    .join(' ');

  const webs = Array.from({ length: levels }).map((_, level) => {
    const levelFactor = (level + 1) / levels;
    const polyPoints = axes
      .map((_, i) => {
        const angle = angleSlice * i - Math.PI / 2;
        const x = center + radius * levelFactor * Math.cos(angle);
        const y = center + radius * levelFactor * Math.sin(angle);
        return `${x},${y}`;
      })
      .join(' ');
    return <polygon key={level} points={polyPoints} fill="none" stroke="currentColor" strokeOpacity="0.14" />;
  });

  const axisLines = axes.map((axis, i) => {
    const angle = angleSlice * i - Math.PI / 2;
    const x = center + radius * Math.cos(angle);
    const y = center + radius * Math.sin(angle);
    const lx = center + (radius + 16) * Math.cos(angle);
    const ly = center + (radius + 16) * Math.sin(angle);

    const anchor = i === 0 ? 'middle' : i < totalAxes / 2 ? 'start' : 'end';
    const baseline = i === 0 ? 'auto' : 'middle';

    return (
      <g key={axis.key}>
        <line x1={center} y1={center} x2={x} y2={y} stroke="currentColor" strokeOpacity="0.14" />
        <text
          x={lx}
          y={ly}
          textAnchor={anchor}
          dominantBaseline={baseline}
          fontSize="8.5"
          className="fill-slate-600 dark:fill-slate-300 font-semibold uppercase tracking-wider"
        >
          {axis.label}
        </text>
      </g>
    );
  });

  const localizedRating = getLocalizedRating(scoreData.rating, t);
  const consistencyMeta = getConsistencyMeta();

  return (
    <Modal
      title={t.score_details_title}
      icon={<Fingerprint size={22} />}
      onClose={onClose}
      size="3xl"
      fullHeight={true}
      noPadding={true}
    >
      {({ close: _close }) => (
        <div className="flex flex-col lg:flex-row h-full bg-slate-50 dark:bg-slate-900 overflow-y-auto lg:overflow-hidden">
          {/* Left Summary & Model Rail */}
          <aside className="lg:w-[340px] xl:w-[368px] bg-white dark:bg-slate-800 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-700 flex flex-col shrink-0 lg:overflow-y-auto custom-scrollbar">
            {/* Gauge + Rating Header */}
            <div className="p-4 border-b border-slate-200 dark:border-slate-700 flex flex-col items-center text-center gap-3">
              <div className="relative w-28 h-28 flex items-center justify-center shrink-0">
                <svg className="w-full h-full transform -rotate-90" viewBox="0 0 100 100">
                  <circle
                    cx="50"
                    cy="50"
                    r="44"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="6"
                    className="text-slate-200 dark:text-slate-700"
                  />
                  <circle
                    cx="50"
                    cy="50"
                    r="44"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="6"
                    strokeLinecap="round"
                    strokeDasharray="276.46"
                    strokeDashoffset={276.46 - (276.46 * scoreData.totalScore) / 100}
                    className={`${getScoreColor(scoreData.totalScore)} transition-all duration-700 ease-out`}
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span
                    className={`text-3xl font-extrabold tracking-tight font-mono tabular-nums ${getScoreColor(
                      scoreData.totalScore
                    )}`}
                  >
                    {scoreData.totalScore}
                  </span>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mt-0.5">
                    {localizedRating}
                  </span>
                </div>
              </div>

              {/* Consistency Audit Status */}
              <div
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-semibold ${consistencyMeta.className}`}
              >
                {consistencyMeta.icon}
                <span>{consistencyMeta.label}</span>
              </div>

              {/* Equation Breakdown Strip */}
              <div className="w-full grid grid-cols-4 border border-slate-200 dark:border-slate-700 rounded-lg divide-x divide-slate-200 dark:divide-slate-700 bg-slate-50 dark:bg-slate-900/50">
                <div className="py-1.5 px-1 text-center">
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                    {t.base_score}
                  </div>
                  <div className="text-sm font-bold font-mono tabular-nums text-slate-800 dark:text-slate-100">
                    {baseScore}
                  </div>
                </div>
                <div className="py-1.5 px-1 text-center">
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                    {t.protection_credit}
                  </div>
                  <div className="text-sm font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                    -{protectionCredit}
                  </div>
                </div>
                <div className="py-1.5 px-1 text-center">
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                    {t.consistency_adjustment}
                  </div>
                  <div className="text-sm font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
                    +{consistencyPenalty}
                  </div>
                </div>
                <div className="py-1.5 px-1 text-center">
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                    {t.final_score}
                  </div>
                  <div
                    className={`text-sm font-bold font-mono tabular-nums ${getScoreColor(
                      scoreData.totalScore
                    )}`}
                  >
                    {scoreData.totalScore}
                  </div>
                </div>
              </div>
            </div>

            {/* 5-Axis Radar Chart */}
            <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-700 flex justify-center">
              <svg
                width={size + 64}
                height={size + 18}
                viewBox={`0 0 ${size + 64} ${size + 18}`}
                className="text-slate-400 dark:text-slate-500 max-w-full"
              >
                <g transform="translate(32, 9)">
                  {webs}
                  {axisLines}
                  <polygon
                    points={points}
                    className="fill-indigo-500/20 stroke-indigo-600 dark:stroke-indigo-400 dark:fill-indigo-400/20"
                    strokeWidth="2"
                  />
                  {axes.map((axis, i) => {
                    const value = axis.score / 100;
                    const angle = angleSlice * i - Math.PI / 2;
                    const x = center + radius * value * Math.cos(angle);
                    const y = center + radius * value * Math.sin(angle);
                    return (
                      <circle
                        key={axis.key}
                        cx={x}
                        cy={y}
                        r="3"
                        className="fill-indigo-600 dark:fill-indigo-300"
                      />
                    );
                  })}
                </g>
              </svg>
            </div>

            {/* Live Category Weights & Sub-scores */}
            <div className="p-4 flex-1 flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200 pb-1.5 border-b border-slate-200 dark:border-slate-700">
                  <span>{t.category_weights}</span>
                  <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    100%
                  </span>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-700/70 mt-0.5">
                  {CATEGORY_ORDER.map((cat) => {
                    const catLabel = t.categories?.[cat] || cat;
                    const weightPct = Math.round((weights[cat] ?? 0) * 100);
                    const catScore = scoreData.categoryScores[cat];
                    return (
                      <div
                        key={cat}
                        className="py-1.5 flex items-center justify-between text-xs text-slate-700 dark:text-slate-300"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-slate-500 dark:text-slate-400 shrink-0">
                            {renderCategoryIcon(cat, 13)}
                          </span>
                          <span className="font-medium truncate">{catLabel}</span>
                          <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            ({weightPct}%)
                          </span>
                        </div>
                        <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                          {catScore}/100
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-slate-700">
                <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                  {t.score_explanation}
                </p>
                {onOpenPoisoning ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    fullWidth
                    onClick={() => {
                      onClose();
                      onOpenPoisoning();
                    }}
                    leftIcon={<ShieldAlert size={14} />}
                  >
                    {t.open_poisoning_tool}
                  </Button>
                ) : null}
              </div>
            </div>
          </aside>

          {/* Right Diagnostic Workspace */}
          <div className="flex-1 flex flex-col lg:h-full overflow-visible lg:overflow-hidden bg-slate-50 dark:bg-slate-900">
            {/* Workspace Header + Export Actions */}
            <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <h4 className="text-sm font-bold text-slate-800 dark:text-slate-100 uppercase tracking-wider flex items-center gap-2">
                  <ShieldCheck size={16} className="text-indigo-600 dark:text-indigo-400 shrink-0" />
                  <span className="truncate">{t.contributing_factors}</span>
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 font-mono tabular-nums">
                  {summaryStats.totalSignals} {t.signals_count} · {summaryStats.exposedCount}{' '}
                  {t.summary_exposed} · {summaryStats.protectedCount} {t.summary_protected} ·{' '}
                  {summaryStats.anomalyCount} {t.summary_anomalies}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleCopyReport}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-700 hover:bg-slate-50 dark:hover:bg-slate-600 text-xs font-medium text-slate-700 dark:text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copiedReport ? (
                    <Check size={13} className="text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <Copy size={13} />
                  )}
                  <span>{copiedReport ? t.copied_report : t.copy_report}</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportJson}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-xs font-semibold text-indigo-700 dark:text-indigo-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download size={13} />
                  <span>{t.export_json}</span>
                </button>
              </div>
            </div>

            {/* Filter & Sort Toolbar */}
            <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-700 bg-slate-100/70 dark:bg-slate-900/70 flex flex-col gap-2 shrink-0">
              {/* Category Filters */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                {(['all', ...CATEGORY_ORDER] as ScoreCategoryFilter[]).map((cat) => {
                  const active = categoryFilter === cat;
                  const label = cat === 'all' ? t.filter_all : t.categories?.[cat] || cat;
                  const count = categoryCounts[cat] ?? 0;
                  return (
                    <button
                      key={cat}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setCategoryFilter(cat)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-indigo-600 text-white border-indigo-600 dark:bg-indigo-500 dark:border-indigo-500'
                          : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
                      }`}
                    >
                      <span>{label}</span>
                      <span
                        className={`font-mono tabular-nums text-[11px] ${
                          active ? 'text-indigo-100' : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Status Filters + Sort Mode */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {(
                    [
                      { key: 'all', label: t.filter_all },
                      { key: 'exposed', label: t.filter_exposed },
                      { key: 'protected', label: t.filter_protected },
                      { key: 'anomaly', label: t.filter_anomaly },
                    ] as Array<{ key: ScoreStatusFilter; label: string }>
                  ).map((item) => {
                    const active = statusFilter === item.key;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setStatusFilter(item.key)}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'bg-slate-800 text-white border-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100'
                            : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mr-0.5">
                    <ArrowUpDown size={12} />
                    {t.sort_label}:
                  </span>
                  {(
                    [
                      { key: 'priority', label: t.sort_priority },
                      { key: 'impact', label: t.sort_impact },
                      { key: 'category', label: t.sort_category },
                    ] as Array<{ key: ScoreSortMode; label: string }>
                  ).map((mode) => {
                    const active = sortBy === mode.key;
                    return (
                      <button
                        key={mode.key}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setSortBy(mode.key)}
                        className={`px-2 py-1 rounded-md text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'bg-indigo-50 text-indigo-700 border-indigo-300 dark:bg-indigo-950/70 dark:text-indigo-200 dark:border-indigo-700'
                            : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
                        }`}
                      >
                        {mode.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 lg:overflow-y-auto overflow-visible p-4 space-y-4 custom-scrollbar">
              {/* Privacy & Consistency Adjustments */}
              {adjustments.length > 0 && categoryFilter === 'all' && statusFilter === 'all' ? (
                <section className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
                    <h5 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                      {t.audit_summary}
                    </h5>
                    <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      -{protectionCredit} / +{consistencyPenalty} {t.pts}
                    </span>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-700/70">
                    {adjustments.map((adj) => {
                      const text = getAdjustmentText(adj, t, lang);
                      const isProtection = adj.kind === 'protection';
                      return (
                        <div
                          key={adj.id}
                          className="px-4 py-2.5 flex items-start justify-between gap-3 text-xs"
                        >
                          <div className="flex items-start gap-2.5 min-w-0">
                            <span
                              className={`mt-0.5 shrink-0 ${
                                isProtection
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-amber-600 dark:text-amber-400'
                              }`}
                            >
                              {isProtection ? (
                                <ShieldCheck size={15} />
                              ) : (
                                <AlertTriangle size={15} />
                              )}
                            </span>
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-800 dark:text-slate-100">
                                {text.label}
                              </div>
                              <div className="text-slate-600 dark:text-slate-300 mt-0.5 leading-snug">
                                {text.detail}
                              </div>
                            </div>
                          </div>
                          <span
                            className={`font-mono tabular-nums font-bold shrink-0 ${
                              isProtection
                                ? 'text-emerald-700 dark:text-emerald-300'
                                : 'text-red-700 dark:text-red-300'
                            }`}
                          >
                            {adj.delta > 0 ? `+${adj.delta}` : adj.delta} {t.pts}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ) : null}

              {/* Top Prioritized Mitigations */}
              {topMitigations.length > 0 && categoryFilter === 'all' && statusFilter === 'all' ? (
                <section className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-700 flex items-center gap-2">
                    <Wrench size={14} className="text-indigo-600 dark:text-indigo-400 shrink-0" />
                    <h5 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                      {t.prioritized_actions}
                    </h5>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-700/70">
                    {topMitigations.map((factor) => {
                      const prio = inferFactorPriority(factor);
                      const remediation = getFactorRemediation(factor.remediationKey, t);
                      return (
                        <div
                          key={`action-${factor.id}`}
                          className="px-4 py-2.5 flex items-start justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span
                                className={`px-1.5 py-0.5 rounded border text-[10px] font-bold font-mono tabular-nums ${getPriorityBadgeStyle(
                                  prio
                                )}`}
                              >
                                {t.priorities?.[prio] || prio}
                              </span>
                              <span className="font-semibold text-slate-800 dark:text-slate-100">
                                {getFactorLabel(factor.id, t)}
                              </span>
                            </div>
                            <p className="text-slate-600 dark:text-slate-300 mt-1 leading-snug">
                              {remediation}
                            </p>
                          </div>
                          <span className="font-mono tabular-nums text-[11px] font-semibold text-slate-600 dark:text-slate-300 shrink-0">
                            +{factor.weightedScore.toFixed(2)} {t.pts}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ) : null}

              {/* Signals Grid or Empty Filter State */}
              {filteredFactors.length === 0 ? (
                <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-10 text-center flex flex-col items-center justify-center gap-3">
                  <Shield size={28} className="text-slate-400 dark:text-slate-500" />
                  <h5 className="text-sm font-bold text-slate-800 dark:text-slate-100">
                    {t.no_matching_factors}
                  </h5>
                  <p className="text-xs text-slate-600 dark:text-slate-300 max-w-md">
                    {t.no_matching_factors_desc}
                  </p>
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-700 hover:bg-slate-100 dark:hover:bg-slate-600 text-xs font-semibold text-slate-800 dark:text-slate-100 transition-colors cursor-pointer"
                  >
                    <RotateCcw size={13} />
                    <span>{t.reset_filters}</span>
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
                  {filteredFactors.map((factor) => {
                    const status = inferFactorStatus(factor);
                    const priority = inferFactorPriority(factor);
                    const statusInfo = getStatusDisplay(status);
                    const formattedValue = formatFactorValue(factor, t, lang);
                    const description = getFactorDescription(factor.description, t);
                    const remediation =
                      status === 'exposed' || status === 'anomaly'
                        ? getFactorRemediation(factor.remediationKey, t)
                        : '';
                    const ratioPct =
                      factor.maxScore > 0 ? Math.min(100, (factor.score / factor.maxScore) * 100) : 0;

                    return (
                      <article
                        key={factor.id}
                        className="bg-white dark:bg-slate-800 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 flex flex-col justify-between gap-2.5"
                      >
                        <div className="space-y-2">
                          {/* Title Row */}
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-start gap-2.5 min-w-0">
                              <span
                                className={`p-2 rounded-lg shrink-0 ${
                                  factor.weightedScore > 0
                                    ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                                    : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                                }`}
                              >
                                {renderCategoryIcon(factor.category, 15)}
                              </span>
                              <div className="min-w-0">
                                <h6 className="text-sm font-bold text-slate-800 dark:text-slate-100 truncate">
                                  {getFactorLabel(factor.id, t)}
                                </h6>
                                <div className="flex items-center gap-x-2 gap-y-1 flex-wrap mt-1 text-[11px]">
                                  <span
                                    className={`px-1.5 py-0.5 rounded border font-mono tabular-nums font-bold shrink-0 ${getPriorityBadgeStyle(
                                      priority
                                    )}`}
                                  >
                                    {t.priorities?.[priority] || priority}
                                  </span>
                                  <span
                                    className={`inline-flex items-center gap-1 font-semibold whitespace-nowrap ${statusInfo.className}`}
                                  >
                                    {statusInfo.icon}
                                    <span>{statusInfo.label}</span>
                                  </span>
                                  <span className="text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                    {t.categories?.[factor.category] || factor.category}
                                  </span>
                                </div>
                              </div>
                            </div>

                            <div className="text-right shrink-0">
                              <div
                                className={`text-xs font-mono tabular-nums font-bold ${
                                  factor.weightedScore > 0
                                    ? 'text-red-700 dark:text-red-300'
                                    : 'text-emerald-700 dark:text-emerald-300'
                                }`}
                              >
                                +{factor.weightedScore.toFixed(2)} {t.pts}
                              </div>
                              <div className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                                {t.raw_score}: {factor.score}/{factor.maxScore}
                              </div>
                            </div>
                          </div>

                          {/* Observed Value */}
                          <div className="bg-slate-100/80 dark:bg-slate-900/70 rounded-md px-2.5 py-1.5 text-xs font-mono text-slate-800 dark:text-slate-200 break-all">
                            {formattedValue}
                          </div>

                          {/* Explanation & Mitigation */}
                          {description ? (
                            <p className="text-xs text-slate-600 dark:text-slate-300 leading-snug">
                              {description}
                            </p>
                          ) : null}

                          {remediation ? (
                            <p className="text-[11px] text-indigo-700 dark:text-indigo-300 leading-snug pt-1 border-t border-slate-100 dark:border-slate-700/70">
                              <span className="font-semibold">{t.remediation_title}: </span>
                              {remediation}
                            </p>
                          ) : null}
                        </div>

                        {/* Impact Bar */}
                        <div className="pt-1">
                          <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400 mb-1">
                            <span>
                              {factor.actionability
                                ? t.actionability?.[factor.actionability] || factor.actionability
                                : null}
                            </span>
                            <span className="font-mono tabular-nums">{Math.round(ratioPct)}%</span>
                          </div>
                          <div className="w-full bg-slate-100 dark:bg-slate-700 h-1.5 rounded-sm overflow-hidden">
                            <div
                              className={`h-full ${getScoreBarBg(ratioPct)} transition-all duration-300`}
                              style={{ width: `${Math.max(ratioPct, factor.score > 0 ? 6 : 2)}%` }}
                            />
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
};
