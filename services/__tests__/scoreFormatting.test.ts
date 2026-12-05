import { describe, it, expect } from 'vitest';
import { calculateFingerprintScore } from '../score';
import {
  buildScoreJsonReport,
  buildScoreTextReport,
  formatFactorValue,
  getLocalizedRating,
  normalizeRatingKey,
  sortAndFilterFactors,
} from '../scoreFormatting';
import { en } from '../../utils/i18n/locales/en';
import { zhCN } from '../../utils/i18n/locales/zh-CN';
import { ru } from '../../utils/i18n/locales/ru';

describe('Fingerprint Score Formatting & Reporting', () => {
  const sampleScore = calculateFingerprintScore({
    canvasHash: 'canvas_hash_123',
    webglHash: 'webgl_hash_456',
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/134.0.0.0',
    os: 'Windows',
    platform: 'Win32',
    cpu: '8',
    memory: '16 GB',
    gpuRenderer: 'ANGLE (NVIDIA GeForce RTX 4070 Direct3D11)',
    battery: '85%',
    screenRes: '2560 x 1440',
    availableSize: '2560 x 1400',
    pixelRatio: 1.5,
    colorDepth: 32,
    colorGamut: 'P3 (Wide)',
    audioRate: '96000 Hz',
    webRTC: '203.0.113.10',
    drmCount: 3,
    speechVoices: 32,
    codecCount: 12,
    touchPoints: 0,
    hdr: true,
    timezone: 'America/New_York',
    languages: 'en-US,en,zh-CN',
    fontsCount: 34,
    gpcEnabled: true,
    adBlockEnabled: false,
    webglExtensionsCount: 28,
    webgpuCompute: true,
  });

  it('normalizes risk ratings and translates across locales', () => {
    expect(normalizeRatingKey('High')).toBe('HIGH');
    expect(normalizeRatingKey('critical')).toBe('CRITICAL');
    expect(normalizeRatingKey('Medium')).toBe('MEDIUM');
    expect(normalizeRatingKey('unknown')).toBe('LOW');

    expect(getLocalizedRating('High', en.scoreModal)).toBe(en.scoreModal.ratings.HIGH);
    expect(getLocalizedRating('High', zhCN.scoreModal)).toBe(zhCN.scoreModal.ratings.HIGH);
    expect(getLocalizedRating('Critical', ru.scoreModal)).toBe(ru.scoreModal.ratings.CRITICAL);
  });

  it('interpolates parameterized factor values across locales', () => {
    const hwFactor = sampleScore.factors.find((f) => f.id === 'hardware_concurrency');
    const fontFactor = sampleScore.factors.find((f) => f.id === 'installed_fonts');
    expect(hwFactor).toBeDefined();
    expect(fontFactor).toBeDefined();

    const hwZh = formatFactorValue(hwFactor!, zhCN.scoreModal, 'zh-CN');
    const fontsRu = formatFactorValue(fontFactor!, ru.scoreModal, 'ru');

    expect(hwZh).toContain('8');
    expect(hwZh).toContain('16');
    expect(hwZh).not.toContain('{cores}');
    expect(fontsRu).toContain('34');
    expect(fontsRu).not.toContain('{count}');
  });

  it('sorts by priority, impact, and category and filters by category/status', () => {
    const byPriority = sortAndFilterFactors(sampleScore.factors, { sortBy: 'priority' });
    expect(byPriority.length).toBe(sampleScore.factors.length);
    const rank = { P0: 0, P1: 1, P2: 2, P3: 3, safe: 4 } as const;
    for (let i = 1; i < byPriority.length; i++) {
      expect(rank[byPriority[i].priority ?? 'safe']).toBeGreaterThanOrEqual(
        rank[byPriority[i - 1].priority ?? 'safe']
      );
    }

    const byImpact = sortAndFilterFactors(sampleScore.factors, { sortBy: 'impact' });
    for (let i = 1; i < byImpact.length; i++) {
      expect(byImpact[i].weightedScore).toBeLessThanOrEqual(byImpact[i - 1].weightedScore);
    }

    const networkOnly = sortAndFilterFactors(sampleScore.factors, { categoryFilter: 'network' });
    expect(networkOnly.length).toBeGreaterThan(0);
    expect(networkOnly.every((f) => f.category === 'network')).toBe(true);

    const exposedOnly = sortAndFilterFactors(sampleScore.factors, { statusFilter: 'exposed' });
    expect(exposedOnly.length).toBeGreaterThan(0);
    expect(exposedOnly.every((f) => f.status === 'exposed')).toBe(true);
  });

  it('builds structured localized JSON and plain-text reports', () => {
    const jsonReport = buildScoreJsonReport(sampleScore, zhCN.scoreModal, 'zh-CN');
    expect(jsonReport.locale).toBe('zh-CN');
    expect(jsonReport.summary.totalScore).toBe(sampleScore.totalScore);
    expect(jsonReport.weights.browser).toBe(0.35);
    expect(jsonReport.factors.length).toBe(sampleScore.factors.length);
    expect(jsonReport.factors.some((f) => Boolean(f.remediation))).toBe(true);

    const textReport = buildScoreTextReport(sampleScore, en.scoreModal, 'en');
    expect(textReport).toContain(en.scoreModal.score_details_title);
    expect(textReport).toContain('35%');
    expect(textReport).toContain('[P0]');
  });
});
