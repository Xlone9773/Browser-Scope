// components/canvas-poisoning/reportExport.ts

import {
  BaselineInspectItem,
  DiagnosticResult,
  PoisoningExportReport,
  PoisoningTranslations
} from './types';
import { computeGlobalShieldVerdict } from './utils';

export const buildPoisoningExportReport = (
  modules: DiagnosticResult[],
  vaultRecords: BaselineInspectItem[] = [],
  appVersion = '2.3.0'
): PoisoningExportReport => {
  const verdict = computeGlobalShieldVerdict(modules);
  return {
    generatedAt: new Date().toISOString(),
    appVersion,
    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : 'unknown',
    overallStatus: verdict.overallStatus,
    shieldLevel: verdict.shieldLevel,
    confidence: verdict.confidence,
    counts: verdict.counts,
    modules,
    vaultRecords
  };
};

export const formatReportAsJson = (report: PoisoningExportReport): string => {
  return JSON.stringify(report, null, 2);
};

export const formatReportAsText = (
  report: PoisoningExportReport,
  t: PoisoningTranslations
): string => {
  const lines: string[] = [];
  lines.push(`=== ${t.title || 'Noise & Poisoning Detection'} ===`);
  lines.push(`Generated: ${report.generatedAt}`);
  lines.push(`User-Agent: ${report.userAgent}`);
  lines.push(
    `Verdict: ${report.overallStatus.toUpperCase()} | Shield: ${report.shieldLevel} | Confidence: ${report.confidence.toUpperCase()}`
  );
  lines.push(
    `Counts: Clean=${report.counts.clean}, Restricted=${report.counts.restricted}, Poisoned=${report.counts.poisoned}`
  );
  lines.push('');

  for (const mod of report.modules) {
    lines.push(
      `[${mod.module.toUpperCase()}] status=${mod.status} confidence=${mod.confidence} duration=${mod.durationMs}ms`
    );
    for (const probe of mod.probes) {
      const metricStr = probe.metrics
        ? Object.entries(probe.metrics)
            .map(([k, v]) => `${k}=${String(v)}`)
            .join(', ')
        : '';
      lines.push(
        `  - (${probe.status}/${probe.confidence}) ${probe.label}: ${probe.detail}${metricStr ? ` [${metricStr}]` : ''}`
      );
    }
    lines.push('');
  }

  if (report.vaultRecords.length > 0) {
    lines.push('--- Secure Baseline Vault ---');
    for (const rec of report.vaultRecords) {
      lines.push(
        `  * ${rec.key}: status=${rec.status}, sync=${rec.storageSync}, hash=${rec.hashPrefix}`
      );
    }
  }

  return lines.join('\n');
};

export const triggerReportDownload = (
  content: string,
  filename: string,
  mimeType: string
): void => {
  if (typeof document === 'undefined' || typeof Blob === 'undefined') return;
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
