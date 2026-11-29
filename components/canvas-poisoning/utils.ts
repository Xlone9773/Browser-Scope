// components/canvas-poisoning/utils.ts

import {
  ConfidenceLevel,
  DiagnosticResult,
  DiagnosticStatus,
  ExtendedWindow,
  HookInspectionResult,
  PixelDiffAnalysis,
  PoisoningTranslations,
  ProbeEvidence,
  TimerQuantizationAnalysis
} from './types';

export const getStatusLabel = (
  status: DiagnosticStatus | 'idle' | 'running',
  t: PoisoningTranslations
): string => {
  switch (status) {
    case 'clean':
      return t.status_clean || 'Clean';
    case 'restricted':
      return t.status_restricted || 'Restricted';
    case 'poisoned':
      return t.status_poisoned || 'Poisoned';
    case 'running':
      return t.status_running || 'Running';
    default:
      return t.status_idle || 'Idle';
  }
};

export const getConfidenceLabel = (
  confidence: ConfidenceLevel,
  t: PoisoningTranslations
): string => {
  switch (confidence) {
    case 'high':
      return t.confidence_high || 'High';
    case 'medium':
      return t.confidence_medium || 'Medium';
    default:
      return t.confidence_low || 'Low';
  }
};

/**
 * 64-bit FNV-1a hex digest for fast, low-collision render & buffer fingerprinting.
 */
export const hashString = (str: string): string => {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= (ch + i) & 0xff;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const hi = (h1 >>> 0).toString(16).padStart(8, '0');
  const lo = (h2 >>> 0).toString(16).padStart(8, '0');
  return `${hi}${lo}`;
};

export const hashByteArray = (bytes: ArrayLike<number>): string => {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i] & 0xff;
    h1 ^= b;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= (b + (i & 0xff)) & 0xff;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
};

const NATIVE_CODE_REGEX = /\{\s*\[native code\]\s*\}/;

export const isHooked = (fn: (...args: never[]) => unknown): boolean => {
  try {
    const ownStr = fn.toString();
    const protoStr = Function.prototype.toString.call(fn);
    if (ownStr !== protoStr) {
      return true;
    }
    return !NATIVE_CODE_REGEX.test(protoStr);
  } catch {
    return true;
  }
};

/**
 * Deeply inspects a property/method against its prototype chain and an optional
 * clean same-origin iframe realm prototype to catch stealth hooks, Proxies,
 * own-property shadowing, and custom Function.prototype.toString spoofs.
 */
export const inspectNativeMethod = (
  instanceOrProto: object | null | undefined,
  prop: string,
  options?: {
    expectedOnPrototype?: boolean;
    prototypeObj?: object | null;
    cleanRealmProto?: object | null;
    label?: string;
  }
): HookInspectionResult => {
  const methodLabel = options?.label || prop;
  const reasons: string[] = [];

  if (!instanceOrProto) {
    return { method: methodLabel, hooked: false, reasons };
  }

  try {
    // 1. Check unexpected own-property shadowing on instances (e.g., navigator.geolocation.getCurrentPosition = ...)
    if (options?.expectedOnPrototype && Object.prototype.hasOwnProperty.call(instanceOrProto, prop)) {
      reasons.push('own_property_shadowing');
    }

    const lookupTarget = options?.prototypeObj ?? instanceOrProto;
    const desc = Object.getOwnPropertyDescriptor(lookupTarget, prop);

    if (!desc && options?.prototypeObj) {
      // Fall back to checking instance directly if descriptor wasn't on prototype
      const instDesc = Object.getOwnPropertyDescriptor(instanceOrProto, prop);
      if (instDesc) {
        reasons.push('descriptor_moved_to_instance');
      }
    }

    const activeDesc =
      desc ??
      (options?.prototypeObj
        ? Object.getOwnPropertyDescriptor(instanceOrProto, prop)
        : undefined);

    if (activeDesc) {
      if (activeDesc.get) {
        const getter = activeDesc.get as unknown as (...args: never[]) => unknown;
        if (isHooked(getter)) {
          reasons.push('getter_non_native_or_tostring_mismatch');
        }
        if (options?.cleanRealmProto) {
          const cleanDesc = Object.getOwnPropertyDescriptor(options.cleanRealmProto, prop);
          if (cleanDesc?.get) {
            try {
              const cleanStr = Function.prototype.toString.call(cleanDesc.get);
              const currStr = Function.prototype.toString.call(activeDesc.get);
              if (cleanStr !== currStr) {
                reasons.push('clean_realm_getter_mismatch');
              }
            } catch {
              reasons.push('clean_realm_getter_error');
            }
          }
        }
      }

      if (typeof activeDesc.value === 'function') {
        const fn = activeDesc.value as unknown as (...args: never[]) => unknown;
        if (isHooked(fn)) {
          reasons.push('method_non_native_or_tostring_mismatch');
        }
        if (activeDesc.value.name && activeDesc.value.name !== prop && !activeDesc.value.name.startsWith('bound ')) {
          reasons.push('function_name_mismatch');
        }
        if (options?.cleanRealmProto) {
          const cleanDesc = Object.getOwnPropertyDescriptor(options.cleanRealmProto, prop);
          if (cleanDesc && typeof cleanDesc.value === 'function') {
            try {
              const cleanStr = Function.prototype.toString.call(cleanDesc.value);
              const currStr = Function.prototype.toString.call(activeDesc.value);
              if (cleanStr !== currStr) {
                reasons.push('clean_realm_method_mismatch');
              }
            } catch {
              reasons.push('clean_realm_method_error');
            }
          } else if (cleanDesc && cleanDesc.get && !activeDesc.get) {
            reasons.push('descriptor_shape_changed');
          }
        }
      }
    }
  } catch {
    reasons.push('inspection_threw_error');
  }

  return {
    method: methodLabel,
    hooked: reasons.length > 0,
    reasons
  };
};

/**
 * Spawns an ephemeral blank same-origin iframe to obtain clean, unmodified prototypes.
 */
export const createCleanRealm = (): { win: Window | null; cleanup: () => void } => {
  if (typeof document === 'undefined' || !document.body) {
    return { win: null, cleanup: () => {} };
  }
  let iframe: HTMLIFrameElement | null = null;
  try {
    iframe = document.createElement('iframe');
    iframe.style.cssText =
      'position:absolute;width:0;height:0;border:0;visibility:hidden;pointer-events:none;left:-9999px;top:-9999px;';
    iframe.setAttribute('aria-hidden', 'true');
    iframe.src = 'about:blank';
    document.body.appendChild(iframe);
    const win = iframe.contentWindow;
    return {
      win,
      cleanup: () => {
        if (iframe && iframe.parentNode) {
          iframe.parentNode.removeChild(iframe);
        }
        iframe = null;
      }
    };
  } catch {
    if (iframe && iframe.parentNode) {
      iframe.parentNode.removeChild(iframe);
    }
    return { win: null, cleanup: () => {} };
  }
};

/**
 * Compares two equal-length RGBA pixel buffers and profiles LSB noise vs structural tampering.
 */
export const analyzePixelBuffers = (
  bufA: ArrayLike<number>,
  bufB: ArrayLike<number>
): PixelDiffAnalysis => {
  const len = Math.min(bufA.length, bufB.length);
  const totalPixels = Math.floor(len / 4);
  if (totalPixels === 0 || bufA.length !== bufB.length) {
    return {
      totalPixels,
      changedPixels: totalPixels,
      maxDelta: 255,
      lsbOnlyPixels: 0,
      lsbRatio: 0,
      pattern: 'structural_diff'
    };
  }

  let changedPixels = 0;
  let maxDelta = 0;
  let lsbOnlyPixels = 0;

  for (let i = 0; i < totalPixels * 4; i += 4) {
    const dr = Math.abs(bufA[i] - bufB[i]);
    const dg = Math.abs(bufA[i + 1] - bufB[i + 1]);
    const db = Math.abs(bufA[i + 2] - bufB[i + 2]);
    const da = Math.abs(bufA[i + 3] - bufB[i + 3]);
    const pixelMax = Math.max(dr, dg, db, da);

    if (pixelMax > 0) {
      changedPixels++;
      if (pixelMax > maxDelta) {
        maxDelta = pixelMax;
      }
      if (pixelMax <= 3) {
        lsbOnlyPixels++;
      }
    }
  }

  if (changedPixels === 0) {
    return {
      totalPixels,
      changedPixels: 0,
      maxDelta: 0,
      lsbOnlyPixels: 0,
      lsbRatio: 0,
      pattern: 'identical'
    };
  }

  const lsbRatio = lsbOnlyPixels / changedPixels;
  const pattern = maxDelta <= 4 && lsbRatio >= 0.75 ? 'lsb_noise' : 'structural_diff';

  return {
    totalPixels,
    changedPixels,
    maxDelta,
    lsbOnlyPixels,
    lsbRatio,
    pattern
  };
};

/**
 * Analyzes an array of high-resolution timer samples (e.g. performance.now() in ms)
 * to identify timer clamping / coarse quantization (Tor, Firefox RFP) or synthetic jitter.
 */
export const analyzeTimerQuantization = (samplesMs: number[]): TimerQuantizationAnalysis => {
  const positiveDeltas: number[] = [];
  for (let i = 1; i < samplesMs.length; i++) {
    const delta = samplesMs[i] - samplesMs[i - 1];
    if (delta > 0) {
      positiveDeltas.push(Number(delta.toFixed(6)));
    }
  }

  if (positiveDeltas.length === 0) {
    return {
      sampleCount: samplesMs.length,
      positiveDeltas: 0,
      minPositiveStepMs: 0,
      medianStepMs: 0,
      uniqueSteps: 0,
      quantizedToMs: null,
      suspicious: false,
      restricted: true
    };
  }

  const sorted = [...positiveDeltas].sort((a, b) => a - b);
  const minPositiveStepMs = sorted[0];
  const medianStepMs = sorted[Math.floor(sorted.length / 2)];
  const roundedSet = new Set(positiveDeltas.map((d) => Number(d.toFixed(3))));

  // Check common anti-fingerprinting clamping buckets (1ms, 2ms, 10ms, 100ms)
  const buckets = [100, 10, 2, 1];
  let quantizedToMs: number | null = null;
  for (const bucket of buckets) {
    if (minPositiveStepMs >= bucket * 0.9) {
      const multiples = positiveDeltas.filter((d) => Math.abs(d / bucket - Math.round(d / bucket)) < 0.05);
      if (multiples.length / positiveDeltas.length >= 0.85) {
        quantizedToMs = bucket;
        break;
      }
    }
  }

  const suspicious = quantizedToMs !== null || minPositiveStepMs >= 0.95;

  return {
    sampleCount: samplesMs.length,
    positiveDeltas: positiveDeltas.length,
    minPositiveStepMs,
    medianStepMs,
    uniqueSteps: roundedSet.size,
    quantizedToMs,
    suspicious,
    restricted: false
  };
};

/**
 * Weighted tri-state aggregator for module verdict + confidence level.
 */
export const summarizeModuleVerdict = (
  probes: ProbeEvidence[]
): { status: DiagnosticStatus; confidence: ConfidenceLevel } => {
  if (probes.length === 0) {
    return { status: 'restricted', confidence: 'low' };
  }

  const poisonedProbes = probes.filter((p) => p.status === 'poisoned');
  if (poisonedProbes.length > 0) {
    const hasHigh = poisonedProbes.some((p) => p.confidence === 'high');
    const confidence: ConfidenceLevel =
      hasHigh || poisonedProbes.length >= 2
        ? 'high'
        : poisonedProbes.some((p) => p.confidence === 'medium')
          ? 'medium'
          : 'low';
    return { status: 'poisoned', confidence };
  }

  const criticalRestricted = probes.filter((p) => p.status === 'restricted' && p.critical !== false);
  const anyRestricted = probes.filter((p) => p.status === 'restricted');
  const cleanProbes = probes.filter((p) => p.status === 'clean');

  if (criticalRestricted.length > 0 || cleanProbes.length === 0) {
    const confidence: ConfidenceLevel =
      cleanProbes.length > 0 ? 'medium' : 'low';
    return { status: 'restricted', confidence };
  }

  if (anyRestricted.length > 0) {
    return { status: 'clean', confidence: 'medium' };
  }

  const hasHighClean = cleanProbes.some((p) => p.confidence === 'high');
  return {
    status: 'clean',
    confidence: hasHighClean ? 'high' : 'medium'
  };
};

/**
 * Computes overall shield evaluation across all executed modules.
 */
export const computeGlobalShieldVerdict = (
  modules: DiagnosticResult[]
): {
  overallStatus: DiagnosticStatus;
  shieldLevel: 'NONE' | 'PRIVACY' | 'HIGH';
  confidence: ConfidenceLevel;
  counts: { clean: number; restricted: number; poisoned: number };
} => {
  const counts = { clean: 0, restricted: 0, poisoned: 0 };
  for (const mod of modules) {
    counts[mod.status]++;
  }

  if (counts.poisoned >= 3) {
    return {
      overallStatus: 'poisoned',
      shieldLevel: 'HIGH',
      confidence: 'high',
      counts
    };
  }
  if (counts.poisoned >= 1) {
    const hasHigh = modules.some((m) => m.status === 'poisoned' && m.confidence === 'high');
    return {
      overallStatus: 'poisoned',
      shieldLevel: 'PRIVACY',
      confidence: hasHigh || counts.poisoned >= 2 ? 'high' : 'medium',
      counts
    };
  }
  if (counts.restricted > 0 && counts.clean === 0) {
    return {
      overallStatus: 'restricted',
      shieldLevel: 'PRIVACY',
      confidence: 'low',
      counts
    };
  }
  if (counts.restricted > 0) {
    return {
      overallStatus: 'restricted',
      shieldLevel: 'NONE',
      confidence: 'medium',
      counts
    };
  }

  return {
    overallStatus: 'clean',
    shieldLevel: 'NONE',
    confidence: 'high',
    counts
  };
};

export const checkAudioHooks = (cleanWin?: Window | null): { hooked: boolean; name?: string; reasons: string[] } => {
  const extWindow = window as unknown as ExtendedWindow;
  const cleanExt = cleanWin as unknown as ExtendedWindow | null | undefined;
  const checks: { obj: object | undefined; cleanObj: object | undefined; prop: string; name: string }[] = [
    {
      obj: window.AudioContext?.prototype,
      cleanObj: cleanExt?.AudioContext?.prototype,
      prop: 'baseLatency',
      name: 'AudioContext.baseLatency'
    },
    {
      obj: window.AudioContext?.prototype,
      cleanObj: cleanExt?.AudioContext?.prototype,
      prop: 'outputLatency',
      name: 'AudioContext.outputLatency'
    },
    {
      obj: extWindow.webkitAudioContext?.prototype,
      cleanObj: cleanExt?.webkitAudioContext?.prototype,
      prop: 'baseLatency',
      name: 'webkitAudioContext.baseLatency'
    },
    {
      obj: window.OfflineAudioContext?.prototype,
      cleanObj: cleanExt?.OfflineAudioContext?.prototype,
      prop: 'startRendering',
      name: 'OfflineAudioContext.startRendering'
    },
    {
      obj: window.AudioBuffer?.prototype,
      cleanObj: cleanExt?.AudioBuffer?.prototype,
      prop: 'getChannelData',
      name: 'AudioBuffer.getChannelData'
    },
    {
      obj: window.AnalyserNode?.prototype,
      cleanObj: cleanExt?.AnalyserNode?.prototype,
      prop: 'getFloatFrequencyData',
      name: 'AnalyserNode.getFloatFrequencyData'
    }
  ];

  for (const check of checks) {
    if (!check.obj) continue;
    const res = inspectNativeMethod(check.obj, check.prop, {
      cleanRealmProto: check.cleanObj,
      label: check.name
    });
    if (res.hooked) {
      return { hooked: true, name: check.name, reasons: res.reasons };
    }
  }
  return { hooked: false, reasons: [] };
};

export const renderAudio = async (): Promise<Float32Array | null> => {
  try {
    const extWindow = window as unknown as ExtendedWindow;
    const AudioCtx = window.OfflineAudioContext || extWindow.webkitOfflineAudioContext;
    if (!AudioCtx) return null;

    const ctx = new AudioCtx(1, Math.floor(44100 * 0.05), 44100);
    const osc = ctx.createOscillator();
    const compressor = ctx.createDynamicsCompressor();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(440, 0);
    osc.frequency.exponentialRampToValueAtTime(880, 0.04);

    compressor.threshold.setValueAtTime(-50, 0);
    compressor.knee.setValueAtTime(40, 0);
    compressor.ratio.setValueAtTime(12, 0);

    gain.gain.setValueAtTime(1, 0);
    gain.gain.linearRampToValueAtTime(0.01, 0.04);

    osc.connect(compressor);
    compressor.connect(gain);
    gain.connect(ctx.destination);

    osc.start(0);
    const renderedBuffer = await ctx.startRendering();
    if (!renderedBuffer) return null;

    return renderedBuffer.getChannelData(0).slice(0, 200);
  } catch {
    return null;
  }
};

export const decodeDataUrlToPixels = (dataUrl: string, width: number, height: number): Promise<Uint8ClampedArray | null> => {
  return new Promise((resolve) => {
    try {
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(null);
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          const data = ctx.getImageData(0, 0, width, height).data;
          resolve(data);
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = dataUrl;
    } catch {
      resolve(null);
    }
  });
};

export const decodeBlobToPixels = (blob: Blob, width: number, height: number): Promise<Uint8ClampedArray | null> => {
  return new Promise((resolve) => {
    try {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            URL.revokeObjectURL(url);
            resolve(null);
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          const data = ctx.getImageData(0, 0, width, height).data;
          URL.revokeObjectURL(url);
          resolve(data);
        } catch {
          URL.revokeObjectURL(url);
          resolve(null);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(null);
      };
      img.src = url;
    } catch {
      resolve(null);
    }
  });
};
