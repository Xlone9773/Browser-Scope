// components/canvas-poisoning/GeolocationTab.tsx

import React, { useCallback, useEffect, useState } from 'react';
import { runGeolocationDiagnostic } from './diagnostics';
import { ModuleWorkbench } from './DiagnosticShared';
import { DiagnosticResult, DiagnosticStatus, PoisoningTranslations } from './types';

interface GeolocationTabProps {
  t: PoisoningTranslations;
}

export const GeolocationTab: React.FC<GeolocationTabProps> = React.memo(({ t }) => {
  const [status, setStatus] = useState<'idle' | 'running' | DiagnosticStatus>(() => {
    try {
      const val = sessionStorage.getItem('browserscope_poisoning_geolocation_status');
      if (val === 'running') return 'idle';
      return (val as 'idle' | DiagnosticStatus) || 'idle';
    } catch {
      return 'idle';
    }
  });
  const [progress, setProgress] = useState<number>(() => {
    try {
      const val = sessionStorage.getItem('browserscope_poisoning_geolocation_progress');
      return val ? parseInt(val, 10) : 0;
    } catch {
      return 0;
    }
  });
  const [logs, setLogs] = useState<string[]>(() => {
    try {
      const val = sessionStorage.getItem('browserscope_poisoning_geolocation_logs');
      return val ? JSON.parse(val) : [];
    } catch {
      return [];
    }
  });
  const [result, setResult] = useState<DiagnosticResult | null>(() => {
    try {
      const val = sessionStorage.getItem('browserscope_poisoning_geolocation_result');
      return val ? JSON.parse(val) : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    try {
      sessionStorage.setItem('browserscope_poisoning_geolocation_status', status);
      sessionStorage.setItem('browserscope_poisoning_geolocation_progress', String(progress));
      sessionStorage.setItem('browserscope_poisoning_geolocation_logs', JSON.stringify(logs));
      sessionStorage.setItem('browserscope_poisoning_geolocation_result', result ? JSON.stringify(result) : '');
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
    const res = await runGeolocationDiagnostic(t, addLog, setProgress);
    setResult(res);
    setStatus(res.status);
  };

  return (
    <ModuleWorkbench
      title={t.geolocation_detection_title || 'Geolocation Hook & Noise Detection'}
      description={
        t.geolocation_detection_desc ||
        'Analyzes high-precision positional drift, circular noise, and userscript hooks without blocking denied prompts.'
      }
      runButtonLabel={t.run_geolocation_test || 'Run Geolocation Test'}
      status={status}
      progress={progress}
      result={result}
      logs={logs}
      onRun={() => void handleRun()}
      t={t}
    />
  );
});

GeolocationTab.displayName = 'GeolocationTab';
