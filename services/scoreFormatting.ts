import {
  FingerprintScore,
  ScoreAdjustment,
  ScoreCategory,
  ScoreFactor,
  ScoreFactorStatus,
  ScorePriority,
} from '../types';
import { formatHertz, formatNumber } from '../utils/formatters';
import { Translation } from '../utils/i18n/types';

export type ScoreCategoryFilter = 'all' | ScoreCategory;
export type ScoreStatusFilter = 'all' | 'exposed' | 'protected' | 'anomaly';
export type ScoreSortMode = 'priority' | 'impact' | 'category';

const PRIORITY_RANK: Record<ScorePriority, number> = {
  P0: 0,
  P1: 1,
  P2: 2,
  P3: 3,
  safe: 4,
};

const CATEGORY_ORDER: Record<ScoreCategory, number> = {
  browser: 0,
  hardware: 1,
  network: 2,
  media: 3,
  screen: 4,
};

export const normalizeRatingKey = (
  rating?: string | null
): 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' => {
  const upper = (rating || '').trim().toUpperCase();
  if (upper === 'CRITICAL') return 'CRITICAL';
  if (upper === 'HIGH') return 'HIGH';
  if (upper === 'MEDIUM') return 'MEDIUM';
  return 'LOW';
};

export const getLocalizedRating = (
  rating: string | undefined,
  tScoreModal?: Translation['scoreModal']
): string => {
  const key = normalizeRatingKey(rating);
  const localized = (tScoreModal?.ratings as Record<string, string> | undefined)?.[key];
  return localized || rating || key;
};

export const interpolateTemplate = (
  template: string,
  params?: Record<string, string | number>,
  locale?: string
): string => {
  if (!params) return template;
  return Object.entries(params).reduce((acc, [key, val]) => {
    const formatted =
      typeof val === 'number'
        ? formatNumber(val, Number.isInteger(val) ? 0 : 2, 0, locale)
        : String(val);
    return acc.split(`{${key}}`).join(formatted);
  }, template);
};

export const formatFactorValue = (
  factor: ScoreFactor,
  tScoreModal: Translation['scoreModal'],
  locale?: string
): string => {
  const valuesDict = (tScoreModal?.values ?? {}) as Record<string, string>;

  if (factor.valueKey === 'val_audio_rate' && typeof factor.valueParams?.rate === 'number') {
    return formatHertz(factor.valueParams.rate, locale);
  }

  if (factor.valueKey && valuesDict[factor.valueKey]) {
    return interpolateTemplate(valuesDict[factor.valueKey], factor.valueParams, locale);
  }

  const raw = factor.value;
  if (typeof raw === 'string' && raw.startsWith('val_') && valuesDict[raw]) {
    return valuesDict[raw];
  }
  if (typeof raw === 'string' && raw === 'Unknown' && valuesDict.val_unknown) {
    return valuesDict.val_unknown;
  }

  return String(raw);
};

export const getFactorLabel = (
  factorId: string,
  tScoreModal: Translation['scoreModal']
): string => {
  const factorsDict = (tScoreModal?.factors ?? {}) as Record<string, string>;
  return factorsDict[factorId] || factorId;
};

export const getFactorDescription = (
  descKey: string | undefined,
  tScoreModal: Translation['scoreModal']
): string => {
  if (!descKey) return '';
  const descDict = (tScoreModal?.descriptions ?? {}) as Record<string, string>;
  return descDict[descKey] || descKey;
};

export const getFactorRemediation = (
  remKey: string | undefined,
  tScoreModal: Translation['scoreModal']
): string => {
  if (!remKey) return '';
  const remDict = (tScoreModal?.remediations ?? {}) as Record<string, string>;
  return remDict[remKey] || '';
};

export const getAdjustmentText = (
  adj: ScoreAdjustment,
  tScoreModal: Translation['scoreModal'],
  locale?: string
): { label: string; detail: string } => {
  const dict = (tScoreModal?.adjustments ?? {}) as Record<string, string>;
  const label = dict[adj.labelKey] || adj.labelKey;
  const detailTemplate = dict[adj.detailKey] || adj.detailKey;
  return {
    label,
    detail: interpolateTemplate(detailTemplate, adj.params, locale),
  };
};

export const inferFactorStatus = (factor: ScoreFactor): ScoreFactorStatus => {
  if (factor.status) return factor.status;
  if (factor.score === 0) return 'generic';
  return 'exposed';
};

export const inferFactorPriority = (factor: ScoreFactor): ScorePriority => {
  if (factor.priority) return factor.priority;
  if (factor.weightedScore <= 0) return 'safe';
  if (factor.weightedScore >= 6) return 'P1';
  if (factor.weightedScore >= 3) return 'P2';
  return 'P3';
};

export const sortAndFilterFactors = (
  factors: ScoreFactor[],
  options: {
    categoryFilter?: ScoreCategoryFilter;
    statusFilter?: ScoreStatusFilter;
    sortBy?: ScoreSortMode;
  } = {}
): ScoreFactor[] => {
  const {
    categoryFilter = 'all',
    statusFilter = 'all',
    sortBy = 'priority',
  } = options;

  const filtered = factors.filter((factor) => {
    if (categoryFilter !== 'all' && factor.category !== categoryFilter) {
      return false;
    }
    if (statusFilter !== 'all') {
      const status = inferFactorStatus(factor);
      if (statusFilter === 'exposed' && status !== 'exposed') return false;
      if (statusFilter === 'protected' && status !== 'protected') return false;
      if (statusFilter === 'anomaly' && status !== 'anomaly') return false;
    }
    return true;
  });

  return [...filtered].sort((a, b) => {
    if (sortBy === 'impact') {
      if (b.weightedScore !== a.weightedScore) {
        return b.weightedScore - a.weightedScore;
      }
      const ratioA = a.maxScore > 0 ? a.score / a.maxScore : 0;
      const ratioB = b.maxScore > 0 ? b.score / b.maxScore : 0;
      return ratioB - ratioA;
    }

    if (sortBy === 'category') {
      const catDiff = CATEGORY_ORDER[a.category] - CATEGORY_ORDER[b.category];
      if (catDiff !== 0) return catDiff;
      return b.weightedScore - a.weightedScore;
    }

    // Default: 'priority'
    const prioDiff = PRIORITY_RANK[inferFactorPriority(a)] - PRIORITY_RANK[inferFactorPriority(b)];
    if (prioDiff !== 0) return prioDiff;
    if (b.weightedScore !== a.weightedScore) {
      return b.weightedScore - a.weightedScore;
    }
    return CATEGORY_ORDER[a.category] - CATEGORY_ORDER[b.category];
  });
};

export const buildScoreJsonReport = (
  scoreData: FingerprintScore,
  tScoreModal: Translation['scoreModal'],
  locale?: string
) => {
  const sortedFactors = sortAndFilterFactors(scoreData.factors, { sortBy: 'priority' });
  const localizedRating = getLocalizedRating(scoreData.rating, tScoreModal);

  return {
    generatedAt: new Date().toISOString(),
    locale: locale || 'en',
    summary: {
      totalScore: scoreData.totalScore,
      ratingKey: normalizeRatingKey(scoreData.rating),
      ratingLabel: localizedRating,
      baseScore: scoreData.baseScore ?? scoreData.totalScore,
      protectionCredit: scoreData.protectionCredit ?? 0,
      consistencyPenalty: scoreData.consistencyPenalty ?? 0,
      consistencyStatus: scoreData.consistencyStatus ?? 'consistent',
    },
    weights: scoreData.weights ?? {
      browser: 0.35,
      hardware: 0.25,
      network: 0.15,
      media: 0.15,
      screen: 0.10,
    },
    categoryScores: scoreData.categoryScores,
    adjustments: (scoreData.adjustments || []).map((adj) => ({
      id: adj.id,
      kind: adj.kind,
      delta: adj.delta,
      severity: adj.severity,
      ...getAdjustmentText(adj, tScoreModal, locale),
    })),
    factors: sortedFactors.map((factor) => ({
      id: factor.id,
      label: getFactorLabel(factor.id, tScoreModal),
      category: factor.category,
      priority: inferFactorPriority(factor),
      status: inferFactorStatus(factor),
      actionability: factor.actionability ?? 'browser_setting',
      value: formatFactorValue(factor, tScoreModal, locale),
      rawScore: factor.score,
      maxScore: factor.maxScore,
      weightedScore: factor.weightedScore,
      description: getFactorDescription(factor.description, tScoreModal),
      remediation: getFactorRemediation(factor.remediationKey, tScoreModal) || undefined,
    })),
  };
};

export const buildScoreTextReport = (
  scoreData: FingerprintScore,
  tScoreModal: Translation['scoreModal'],
  locale?: string
): string => {
  const report = buildScoreJsonReport(scoreData, tScoreModal, locale);
  const lines: string[] = [
    `${tScoreModal.score_details_title}: ${report.summary.totalScore}/100 (${report.summary.ratingLabel})`,
    `${tScoreModal.base_score}: ${report.summary.baseScore} | ${tScoreModal.protection_credit}: -${report.summary.protectionCredit} | ${tScoreModal.consistency_adjustment}: +${report.summary.consistencyPenalty}`,
    '',
    `${tScoreModal.category_weights}:`,
    ...(['browser', 'hardware', 'network', 'media', 'screen'] as const).map((cat) => {
      const label = tScoreModal.categories[cat] || cat;
      const weightPct = Math.round((report.weights[cat] || 0) * 100);
      const catScore = report.categoryScores[cat];
      return `  - ${label} (${weightPct}%): ${catScore}/100`;
    }),
  ];

  if (report.adjustments.length > 0) {
    lines.push('', `${tScoreModal.audit_summary}:`);
    for (const adj of report.adjustments) {
      const sign = adj.delta > 0 ? `+${adj.delta}` : `${adj.delta}`;
      lines.push(`  - [${sign}] ${adj.label}: ${adj.detail}`);
    }
  }

  lines.push('', `${tScoreModal.contributing_factors} (${report.factors.length}):`);
  for (const factor of report.factors) {
    const ptsUnit = tScoreModal.pts || 'pts';
    lines.push(
      `  - [${factor.priority}] ${factor.label}: ${factor.value} (+${factor.weightedScore.toFixed(2)} ${ptsUnit}, ${factor.rawScore}/${factor.maxScore})`
    );
    if (factor.remediation && (factor.status === 'exposed' || factor.status === 'anomaly')) {
      lines.push(`      -> ${factor.remediation}`);
    }
  }

  return lines.join('\n');
};
