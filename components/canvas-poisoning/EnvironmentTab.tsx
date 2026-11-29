// components/canvas-poisoning/EnvironmentTab.tsx

import React, { useCallback, useEffect, useState } from 'react';
import { runEnvironmentTimingDiagnostic } from './diagnostics';
import { ModuleWorkbench } from './DiagnosticShared';
import { DiagnosticResult, DiagnosticStatus, PoisoningTranslations } from './types';

interface EnvironmentTabProps {
  t: PoisoningTranslations;
}

export const EnvironmentTab: React.FC<EnvironmentTabProps> = React.memo(({ t }) => {
  const [status, setStatus] = useState<'idle' | 'running' | DiagnosticStatus>(() => {
    try {
      const val = sessionStorage.getItem('browserscope_poisoning_env_status');
      if (val === 'running') return 'idle';
      return (val as 'idle' | DiagnosticStatus) || 'idle';
    } catch {
      return 'idle';
    }
  });
  const [progress, setProgress] = useState<number>(() => {
    try {
      const val = sessionStorage.getItem('browserscope_poisoning_env_progress');
      return val ? parseInt(val, 10) : 0;
    } catch {
      return 0;
    }
  });
  const [logs, setLogs] = useState<string[]>(() => {
    try {
      const val = sessionStorage.getItem('browserscope_poisoning_env_logs');
      return val ? JSON.parse(val) : [];
    } catch {
      return [];
    }
  });
  const [result, setResult] = useState<DiagnosticResult | null>(() => {
    try {
      const val = sessionStorage.getItem('browserscope_poisoning_env_result');
      return val ? JSON.parse(val) : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    try {
      sessionStorage.setItem('browserscope_poisoning_env_status', status);
      sessionStorage.setItem('browserscope_poisoning_env_progress', String(progress));
      sessionStorage.setItem('browserscope_poisoning_env_logs', JSON.stringify(logs));
      sessionStorage.setItem('browserscope_poisoning_env_result', result ? JSON.stringify(result) : '');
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
    const res = await runEnvironmentTimingDiagnostic(t, addLog, setProgress);
    setResult(res);
    setStatus(res.status);
  };

  return (
    <ModuleWorkbench
      title={t.env_detection_title || 'Timing, Timezone & Cross-Context Consistency'}
      description={
        t.env_detection_desc ||
        'Audits performance.now() quantization, Intl vs Date timezone offset parity, User-Agent Client Hints, and Dedicated Worker environment consistency.'
      }
      runButtonLabel={t.run_env_test || 'Run Environment Test'}
      status={status}
      progress={progress}
      result={result}
      logs={logs}
      onRun={() => void handleRun()}
      t={t}
    />
  );
});

EnvironmentTab.displayName = 'EnvironmentTab';
