// components/canvas-poisoning/MediaTab.tsx

import React, { useCallback, useEffect, useState } from 'react';
import { runMediaDiagnostic } from './diagnostics';
import { ModuleWorkbench } from './DiagnosticShared';
import { DiagnosticResult, DiagnosticStatus, PoisoningTranslations } from './types';

interface MediaTabProps {
  t: PoisoningTranslations;
}

export const MediaTab: React.FC<MediaTabProps> = React.memo(({ t }) => {
  const [status, setStatus] = useState<'idle' | 'running' | DiagnosticStatus>(() => {
    try {
      const val = sessionStorage.getItem('browserscope_poisoning_media_status');
      if (val === 'running') return 'idle';
      return (val as 'idle' | DiagnosticStatus) || 'idle';
    } catch {
      return 'idle';
    }
  });
  const [progress, setProgress] = useState<number>(() => {
    try {
      const val = sessionStorage.getItem('browserscope_poisoning_media_progress');
      return val ? parseInt(val, 10) : 0;
    } catch {
      return 0;
    }
  });
  const [logs, setLogs] = useState<string[]>(() => {
    try {
      const val = sessionStorage.getItem('browserscope_poisoning_media_logs');
      return val ? JSON.parse(val) : [];
    } catch {
      return [];
    }
  });
  const [result, setResult] = useState<DiagnosticResult | null>(() => {
    try {
      const val = sessionStorage.getItem('browserscope_poisoning_media_result');
      return val ? JSON.parse(val) : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    try {
      sessionStorage.setItem('browserscope_poisoning_media_status', status);
      sessionStorage.setItem('browserscope_poisoning_media_progress', String(progress));
      sessionStorage.setItem('browserscope_poisoning_media_logs', JSON.stringify(logs));
      sessionStorage.setItem('browserscope_poisoning_media_result', result ? JSON.stringify(result) : '');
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
    const res = await runMediaDiagnostic(t, addLog, setProgress);
    setResult(res);
    setStatus(res.status);
  };

  return (
    <ModuleWorkbench
      title={t.media_detection_title || 'Media Devices Enumeration & ID Poisoning Detection'}
      description={
        t.media_detection_desc ||
        'Audits navigator.mediaDevices.enumerateDevices() hooks, deviceId/groupId stability, and vault baselines.'
      }
      runButtonLabel={t.run_media_test || 'Run Media Test'}
      status={status}
      progress={progress}
      result={result}
      logs={logs}
      onRun={() => void handleRun()}
      t={t}
    />
  );
});

MediaTab.displayName = 'MediaTab';
