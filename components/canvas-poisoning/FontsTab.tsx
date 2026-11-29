// components/canvas-poisoning/FontsTab.tsx

import React, { useCallback, useEffect, useState } from 'react';
import { runFontDiagnostic } from './diagnostics';
import { ModuleWorkbench } from './DiagnosticShared';
import { DiagnosticResult, DiagnosticStatus, PoisoningTranslations } from './types';

interface FontsTabProps {
  t: PoisoningTranslations;
}

export const FontsTab: React.FC<FontsTabProps> = React.memo(({ t }) => {
  const [status, setStatus] = useState<'idle' | 'running' | DiagnosticStatus>(() => {
    try {
      const val = sessionStorage.getItem('browserscope_poisoning_fonts_status');
      if (val === 'running') return 'idle';
      return (val as 'idle' | DiagnosticStatus) || 'idle';
    } catch {
      return 'idle';
    }
  });
  const [progress, setProgress] = useState<number>(() => {
    try {
      const val = sessionStorage.getItem('browserscope_poisoning_fonts_progress');
      return val ? parseInt(val, 10) : 0;
    } catch {
      return 0;
    }
  });
  const [logs, setLogs] = useState<string[]>(() => {
    try {
      const val = sessionStorage.getItem('browserscope_poisoning_fonts_logs');
      return val ? JSON.parse(val) : [];
    } catch {
      return [];
    }
  });
  const [result, setResult] = useState<DiagnosticResult | null>(() => {
    try {
      const val = sessionStorage.getItem('browserscope_poisoning_fonts_result');
      return val ? JSON.parse(val) : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    try {
      sessionStorage.setItem('browserscope_poisoning_fonts_status', status);
      sessionStorage.setItem('browserscope_poisoning_fonts_progress', String(progress));
      sessionStorage.setItem('browserscope_poisoning_fonts_logs', JSON.stringify(logs));
      sessionStorage.setItem('browserscope_poisoning_fonts_result', result ? JSON.stringify(result) : '');
    } catch (e) {
      console.error(e);
    }
  }, [status, progress, logs, result]);

  const addLog = useCallback((msg: string) => {
    setLogs((prev) => [...prev, msg]);
  }, []);

  const handleRun = async () => {
    setStatus('running');
    setProgress(0);
    setLogs([]);
    setResult(null);
    const res = await runFontDiagnostic(t, addLog, setProgress);
    setResult(res);
    setStatus(res.status);
  };

  return (
    <ModuleWorkbench
      title={t.font_detection_title || 'Font & Farbling Detection'}
      description={t.font_detection_desc || 'Detects Font Farbling jitter, fallback shielding, and font API hooks.'}
      runButtonLabel={t.run_font_test || 'Run Font Test'}
      status={status}
      progress={progress}
      result={result}
      logs={logs}
      onRun={() => void handleRun()}
      t={t}
    />
  );
});

FontsTab.displayName = 'FontsTab';
