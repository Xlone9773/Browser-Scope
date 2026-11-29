// components/canvas-poisoning/HardwareTab.tsx

import React, { useCallback, useEffect, useState } from 'react';
import { Activity, Cpu, HardDrive } from 'lucide-react';
import { runHardwareDiagnostic } from './diagnostics';
import { ModuleWorkbench } from './DiagnosticShared';
import { BenchmarkResult, DiagnosticResult, DiagnosticStatus, PoisoningTranslations } from './types';

interface HardwareTabProps {
  t: PoisoningTranslations;
}

export const HardwareTab: React.FC<HardwareTabProps> = React.memo(({ t }) => {
  const [status, setStatus] = useState<'idle' | 'running' | DiagnosticStatus>(() => {
    try {
      const val = sessionStorage.getItem('browserscope_poisoning_hardware_status');
      if (val === 'running') return 'idle';
      return (val as 'idle' | DiagnosticStatus) || 'idle';
    } catch {
      return 'idle';
    }
  });
  const [progress, setProgress] = useState<number>(() => {
    try {
      const val = sessionStorage.getItem('browserscope_poisoning_hardware_progress');
      return val ? parseInt(val, 10) : 0;
    } catch {
      return 0;
    }
  });
  const [logs, setLogs] = useState<string[]>(() => {
    try {
      const val = sessionStorage.getItem('browserscope_poisoning_hardware_logs');
      return val ? JSON.parse(val) : [];
    } catch {
      return [];
    }
  });
  const [result, setResult] = useState<DiagnosticResult | null>(() => {
    try {
      const val = sessionStorage.getItem('browserscope_poisoning_hardware_result');
      return val ? JSON.parse(val) : null;
    } catch {
      return null;
    }
  });
  const [benchmarkData, setBenchmarkData] = useState<BenchmarkResult[]>(() => {
    try {
      const val = sessionStorage.getItem('browserscope_poisoning_hardware_benchmarkData');
      return val ? JSON.parse(val) : [];
    } catch {
      return [];
    }
  });
  const [detectedCores, setDetectedCores] = useState<number | null>(() => {
    try {
      const val = sessionStorage.getItem('browserscope_poisoning_hardware_detectedCores');
      return val ? parseInt(val, 10) : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    try {
      sessionStorage.setItem('browserscope_poisoning_hardware_status', status);
      sessionStorage.setItem('browserscope_poisoning_hardware_progress', String(progress));
      sessionStorage.setItem('browserscope_poisoning_hardware_logs', JSON.stringify(logs));
      sessionStorage.setItem('browserscope_poisoning_hardware_result', result ? JSON.stringify(result) : '');
      sessionStorage.setItem('browserscope_poisoning_hardware_benchmarkData', JSON.stringify(benchmarkData));
      sessionStorage.setItem('browserscope_poisoning_hardware_detectedCores', detectedCores !== null ? String(detectedCores) : '');
    } catch (e) {
      console.error(e);
    }
  }, [status, progress, logs, result, benchmarkData, detectedCores]);

  const addLog = useCallback((msg: string) => {
    setLogs((prev) => [...prev, msg]);
  }, []);

  const runHardwareTest = async () => {
    setStatus('running');
    setProgress(0);
    setLogs([]);
    setResult(null);
    setBenchmarkData([]);
    setDetectedCores(null);

    const res = await runHardwareDiagnostic(t, addLog, setProgress, setBenchmarkData, setDetectedCores);
    setResult(res);
    setStatus(res.status);
  };

  const declaredMemory = (navigator as unknown as { deviceMemory?: number }).deviceMemory;

  const hardwareVisuals = (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="flex items-center gap-3 bg-white dark:bg-slate-800/90 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80">
          <div className="p-2 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400">
            <Cpu size={18} />
          </div>
          <div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium block">
              {t.hardware_cores || 'Declared CPU Cores'}
            </span>
            <span className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {navigator.hardwareConcurrency || (t.hardware_unknown_spec || 'Unknown')}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-3 bg-white dark:bg-slate-800/90 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80">
          <div className="p-2 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400">
            <HardDrive size={18} />
          </div>
          <div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium block">
              {t.hardware_memory || 'Declared Device Memory'}
            </span>
            <span className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {declaredMemory ? `${declaredMemory} ${t.hardware_memory_gb || 'GB'}` : (t.hardware_unknown_spec || 'Unknown')}
            </span>
          </div>
        </div>
      </div>

      {benchmarkData.length > 0 && (
        <div className="bg-white dark:bg-slate-800/90 p-4 rounded-xl border border-slate-200 dark:border-slate-700/80 space-y-3">
          <h5 className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
            <Activity size={14} className="text-indigo-500" />
            <span>{t.hardware_benchmark_result || 'Web Worker Multithreading Concurrency Throughput'}</span>
          </h5>
          <div className="space-y-2.5">
            {benchmarkData.map((data) => {
              const percentage = Math.max(5, Math.min(100, (data.speedup / 12) * 100));
              const realCores = navigator.hardwareConcurrency || 4;
              const isOverDeclaredCores = data.concurrency > realCores;

              return (
                <div key={data.concurrency} className="flex items-center gap-3 text-xs">
                  <div className="w-14 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                    {data.concurrency} {t.hardware_thrs || 'Thrs'}
                  </div>
                  <div className="flex-1 bg-slate-100 dark:bg-slate-900 h-5 rounded-md overflow-hidden relative">
                    <div
                      className={`h-full rounded-md transition-all duration-300 ${
                        isOverDeclaredCores && data.speedup > realCores * 1.15
                          ? 'bg-rose-500'
                          : 'bg-indigo-600 dark:bg-indigo-500'
                      }`}
                      style={{ width: `${percentage}%` }}
                    />
                    <span className="absolute inset-y-0 left-2.5 flex items-center font-mono tabular-nums text-[10px] text-slate-800 dark:text-slate-100 font-semibold">
                      {(t.hardware_speedup_label || '{speedup}x speedup').replace('{speedup}', data.speedup.toFixed(2))}
                    </span>
                  </div>
                  <div className="w-24 text-right font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {(t.hardware_ops_label || '{ops} ops').replace('{ops}', data.ops.toLocaleString())}
                  </div>
                </div>
              );
            })}
          </div>
          {detectedCores !== null && (
            <div className="pt-2.5 border-t border-slate-200 dark:border-slate-700/80 flex items-center justify-between text-xs">
              <span className="text-slate-500 dark:text-slate-400">
                {t.hardware_detected_saturation || 'Benchmark Detected Saturation Core Count:'}
              </span>
              <span className="font-bold text-indigo-600 dark:text-indigo-400 font-mono tabular-nums">
                {(t.hardware_physical_cores || '~{cores} Physical Cores').replace('{cores}', String(detectedCores))}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );

  return (
    <ModuleWorkbench
      title={t.hardware_detection_title || 'Core Hardware Config & Worker Concurrency Probing'}
      description={
        t.hardware_detection_desc ||
        'Compares declared navigator specs against Dedicated Worker descriptors and multi-thread scaling curves.'
      }
      runButtonLabel={t.run_hardware_test || 'Run Hardware Test'}
      status={status}
      progress={progress}
      result={result}
      logs={logs}
      onRun={() => void runHardwareTest()}
      t={t}
      extraPreview={hardwareVisuals}
    />
  );
});

HardwareTab.displayName = 'HardwareTab';
