// components/canvas-poisoning/GeometryTab.tsx

import React, { useCallback, useEffect, useState } from 'react';
import { runGeometryDiagnostic } from './diagnostics';
import { ModuleWorkbench } from './DiagnosticShared';
import { DiagnosticResult, DiagnosticStatus, PoisoningTranslations } from './types';

interface GeometryTabProps {
  t: PoisoningTranslations;
}

export const GeometryTab: React.FC<GeometryTabProps> = React.memo(({ t }) => {
  const [status, setStatus] = useState<'idle' | 'running' | DiagnosticStatus>(() => {
    try {
      const val = sessionStorage.getItem('browserscope_poisoning_geometry_status');
      if (val === 'running') return 'idle';
      return (val as 'idle' | DiagnosticStatus) || 'idle';
    } catch {
      return 'idle';
    }
  });
  const [progress, setProgress] = useState<number>(() => {
    try {
      const val = sessionStorage.getItem('browserscope_poisoning_geometry_progress');
      return val ? parseInt(val, 10) : 0;
    } catch {
      return 0;
    }
  });
  const [logs, setLogs] = useState<string[]>(() => {
    try {
      const val = sessionStorage.getItem('browserscope_poisoning_geometry_logs');
      return val ? JSON.parse(val) : [];
    } catch {
      return [];
    }
  });
  const [result, setResult] = useState<DiagnosticResult | null>(() => {
    try {
      const val = sessionStorage.getItem('browserscope_poisoning_geometry_result');
      return val ? JSON.parse(val) : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    try {
      sessionStorage.setItem('browserscope_poisoning_geometry_status', status);
      sessionStorage.setItem('browserscope_poisoning_geometry_progress', String(progress));
      sessionStorage.setItem('browserscope_poisoning_geometry_logs', JSON.stringify(logs));
      sessionStorage.setItem('browserscope_poisoning_geometry_result', result ? JSON.stringify(result) : '');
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
    const res = await runGeometryDiagnostic(t, addLog, setProgress);
    setResult(res);
    setStatus(res.status);
  };

  return (
    <ModuleWorkbench
      title={t.geometry_detection_title || 'Geometry & DOMRect Poisoning Detection'}
      description={
        t.geometry_detection_desc ||
        'Reads nested 3D SVG DOMRect and getClientRects values at high frequency and checks prototype hooks.'
      }
      runButtonLabel={t.run_geometry_test || 'Run Geometry Test'}
      status={status}
      progress={progress}
      result={result}
      logs={logs}
      onRun={() => void handleRun()}
      t={t}
    />
  );
});

GeometryTab.displayName = 'GeometryTab';
