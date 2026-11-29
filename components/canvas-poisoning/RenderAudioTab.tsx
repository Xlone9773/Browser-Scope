// components/canvas-poisoning/RenderAudioTab.tsx

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { runRenderAudioDiagnostic } from './diagnostics';
import { ModuleWorkbench } from './DiagnosticShared';
import { DiagnosticResult, DiagnosticStatus, PoisoningTranslations } from './types';

interface RenderAudioTabProps {
  t: PoisoningTranslations;
}

export const RenderAudioTab: React.FC<RenderAudioTabProps> = React.memo(({ t }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const webglRef = useRef<HTMLCanvasElement>(null);

  const [status, setStatus] = useState<'idle' | 'running' | DiagnosticStatus>(() => {
    try {
      const val = sessionStorage.getItem('browserscope_poisoning_renderaudio_status');
      if (val === 'running') return 'idle';
      return (val as 'idle' | DiagnosticStatus) || 'idle';
    } catch {
      return 'idle';
    }
  });
  const [progress, setProgress] = useState<number>(() => {
    try {
      const val = sessionStorage.getItem('browserscope_poisoning_renderaudio_progress');
      return val ? parseInt(val, 10) : 0;
    } catch {
      return 0;
    }
  });
  const [logs, setLogs] = useState<string[]>(() => {
    try {
      const val = sessionStorage.getItem('browserscope_poisoning_renderaudio_logs');
      return val ? JSON.parse(val) : [];
    } catch {
      return [];
    }
  });
  const [result, setResult] = useState<DiagnosticResult | null>(() => {
    try {
      const val = sessionStorage.getItem('browserscope_poisoning_renderaudio_result');
      return val ? JSON.parse(val) : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    try {
      sessionStorage.setItem('browserscope_poisoning_renderaudio_status', status);
      sessionStorage.setItem('browserscope_poisoning_renderaudio_progress', String(progress));
      sessionStorage.setItem('browserscope_poisoning_renderaudio_logs', JSON.stringify(logs));
      sessionStorage.setItem('browserscope_poisoning_renderaudio_result', result ? JSON.stringify(result) : '');
    } catch (e) {
      console.error(e);
    }
  }, [status, progress, logs, result]);

  const addLog = useCallback((msg: string) => {
    setLogs((prev) => [...prev, msg]);
  }, []);

  const runTest = async () => {
    setStatus('running');
    setProgress(0);
    setLogs([]);
    setResult(null);

    const res = await runRenderAudioDiagnostic(t, addLog, setProgress, canvasRef.current, webglRef.current);
    setResult(res);
    setStatus(res.status);
  };

  const previewStrip = (
    <div className="flex flex-wrap gap-6 justify-center py-4 px-4 bg-white dark:bg-slate-800/70 rounded-xl border border-slate-200 dark:border-slate-700/80">
      <div className="space-y-1.5 text-center">
        <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium block">
          {t.label_2d_canvas || '2D Canvas'}
        </span>
        <canvas
          ref={canvasRef}
          width={200}
          height={50}
          data-testid="poisoning-2d-canvas"
          className="border border-slate-200 dark:border-slate-600 rounded-md bg-white"
        />
      </div>
      <div className="space-y-1.5 text-center">
        <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium block">
          {t.label_webgl2 || 'WebGL2 / WebGL'}
        </span>
        <canvas
          ref={webglRef}
          width={200}
          height={50}
          data-testid="poisoning-webgl-canvas"
          className="border border-slate-200 dark:border-slate-600 rounded-md bg-slate-950"
        />
      </div>
    </div>
  );

  return (
    <ModuleWorkbench
      title={t.desc_title || 'Noise Injection & Pixel Forensics'}
      description={
        t.desc ||
        'Compares Canvas 2D getImageData/toDataURL/toBlob/OffscreenCanvas buffers for LSB noise, renders WebGL2 shaders, and checks OfflineAudio hooks.'
      }
      runButtonLabel={t.run_test || 'Run Poisoning Test'}
      status={status}
      progress={progress}
      result={result}
      logs={logs}
      onRun={() => void runTest()}
      t={t}
      extraPreview={previewStrip}
    />
  );
});

RenderAudioTab.displayName = 'RenderAudioTab';
