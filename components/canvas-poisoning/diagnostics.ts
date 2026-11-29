// components/canvas-poisoning/diagnostics.ts

import {
  BenchmarkResult,
  DiagnosticResult,
  PoisoningTranslations,
  ProbeEvidence,
  ExtendedWindow
} from './types';
import {
  analyzePixelBuffers,
  analyzeTimerQuantization,
  checkAudioHooks,
  createCleanRealm,
  decodeBlobToPixels,
  decodeDataUrlToPixels,
  hashByteArray,
  hashString,
  inspectNativeMethod,
  renderAudio,
  summarizeModuleVerdict
} from './utils';
import { verifyOrStoreBaseline } from './secureBaseline';

export type { DiagnosticResult, BenchmarkResult };

const cpuBenchmarkWorkerCode = `
  self.onmessage = function(e) {
    const duration = e.data || 50;
    const start = performance.now();
    let ops = 0;
    while (performance.now() - start < duration) {
      ops += Math.sin(ops) + Math.cos(ops);
    }
    self.postMessage(ops);
  };
`;

const parityWorkerCode = `
  self.onmessage = function() {
    let tz = '';
    try {
      tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    } catch (e) {}
    let offscreenHash = null;
    try {
      if (typeof OffscreenCanvas !== 'undefined') {
        const oc = new OffscreenCanvas(120, 40);
        const ctx = oc.getContext('2d', { willReadFrequently: true });
        if (ctx) {
          const g = ctx.createLinearGradient(0, 0, 120, 40);
          g.addColorStop(0, '#ef4444');
          g.addColorStop(0.5, '#10b981');
          g.addColorStop(1, '#3b82f6');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, 120, 40);
          ctx.fillStyle = '#ffffff';
          ctx.font = '14px sans-serif';
          ctx.fillText('WorkerParity', 8, 24);
          const data = ctx.getImageData(0, 0, 120, 40).data;
          let h = 2166136261;
          for (let i = 0; i < data.length; i += 4) {
            h ^= data[i] ^ data[i + 1] ^ data[i + 2];
            h = Math.imul(h, 16777619);
          }
          offscreenHash = (h >>> 0).toString(16);
        }
      }
    } catch (e) {}
    self.postMessage({
      hardwareConcurrency: navigator.hardwareConcurrency || 0,
      deviceMemory: navigator.deviceMemory || 0,
      platform: navigator.platform || '',
      userAgent: navigator.userAgent || '',
      language: navigator.language || '',
      languages: Array.isArray(navigator.languages) ? navigator.languages.join(',') : '',
      timeZone: tz,
      offscreenHash
    });
  };
`;

interface WorkerParitySnapshot {
  hardwareConcurrency: number;
  deviceMemory: number;
  platform: string;
  userAgent: string;
  language: string;
  languages: string;
  timeZone: string;
  offscreenHash: string | null;
}

const probeWorkerEnvironment = (): Promise<{ supported: boolean; blocked: boolean; data?: WorkerParitySnapshot }> => {
  if (typeof Worker === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined') {
    return Promise.resolve({ supported: false, blocked: false });
  }
  return new Promise((resolve) => {
    let workerUrl = '';
    let worker: Worker | null = null;
    let settled = false;
    const finish = (res: { supported: boolean; blocked: boolean; data?: WorkerParitySnapshot }) => {
      if (settled) return;
      settled = true;
      if (worker) {
        try {
          worker.terminate();
        } catch {
          // Ignore
        }
      }
      if (workerUrl) {
        try {
          URL.revokeObjectURL(workerUrl);
        } catch {
          // Ignore
        }
      }
      resolve(res);
    };

    const timer = setTimeout(() => finish({ supported: true, blocked: true }), 1500);
    try {
      const blob = new Blob([parityWorkerCode], { type: 'application/javascript' });
      workerUrl = URL.createObjectURL(blob);
      worker = new Worker(workerUrl);
      worker.onmessage = (e) => {
        clearTimeout(timer);
        finish({ supported: true, blocked: false, data: e.data as WorkerParitySnapshot });
      };
      worker.onerror = () => {
        clearTimeout(timer);
        finish({ supported: true, blocked: true });
      };
      worker.postMessage(null);
    } catch {
      clearTimeout(timer);
      finish({ supported: true, blocked: true });
    }
  });
};

// Shared 2D Canvas pattern helper
const drawCanvasScene = (ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, width: number, height: number, offset = 0) => {
  ctx.clearRect(0, 0, width, height);
  const gradient = ctx.createLinearGradient(0, 0, width, height);
  gradient.addColorStop(0, '#ff1b6b');
  gradient.addColorStop(0.5, '#10b981');
  gradient.addColorStop(1, '#3b82f6');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.font = '16px "Arial", sans-serif';
  ctx.fillText(`Noise Test ${offset}`, 10, 28);
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(width - 42, Math.floor(height / 2), 12, 0, Math.PI * 1.65);
  ctx.stroke();
};

const drawWorkerMatchingOffscreen = (ctx: OffscreenCanvasRenderingContext2D): string => {
  const g = ctx.createLinearGradient(0, 0, 120, 40);
  g.addColorStop(0, '#ef4444');
  g.addColorStop(0.5, '#10b981');
  g.addColorStop(1, '#3b82f6');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 120, 40);
  ctx.fillStyle = '#ffffff';
  ctx.font = '14px sans-serif';
  ctx.fillText('WorkerParity', 8, 24);
  const data = ctx.getImageData(0, 0, 120, 40).data;
  let h = 2166136261;
  for (let i = 0; i < data.length; i += 4) {
    h ^= data[i] ^ data[i + 1] ^ data[i + 2];
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
};

// WebGL2 / WebGL1 triangle shader helper
const drawWebGLTriangleScene = (gl: WebGLRenderingContext | WebGL2RenderingContext): boolean => {
  const vsSource = `
    attribute vec2 a_pos;
    attribute vec3 a_color;
    varying vec3 v_color;
    void main() {
      gl_Position = vec4(a_pos, 0.0, 1.0);
      v_color = a_color;
    }
  `;
  const fsSource = `
    precision mediump float;
    varying vec3 v_color;
    void main() {
      gl_FragColor = vec4(v_color, 1.0);
    }
  `;

  const compile = (type: number, src: string) => {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  };

  const vs = compile(gl.VERTEX_SHADER, vsSource);
  const fs = compile(gl.FRAGMENT_SHADER, fsSource);
  if (!vs || !fs) return false;

  const program = gl.createProgram();
  if (!program) return false;
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    return false;
  }

  const vertices = new Float32Array([
    -0.85, -0.75, 0.95, 0.25, 0.35,
     0.85, -0.75, 0.15, 0.85, 0.45,
     0.0,   0.85, 0.20, 0.45, 0.95
  ]);

  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);

  gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
  gl.clearColor(0.08, 0.11, 0.18, 1.0);
  gl.clear(gl.COLOR_BUFFER_BIT);

  gl.useProgram(program);
  const stride = 5 * Float32Array.BYTES_PER_ELEMENT;
  const posLoc = gl.getAttribLocation(program, 'a_pos');
  const colLoc = gl.getAttribLocation(program, 'a_color');
  gl.enableVertexAttribArray(posLoc);
  gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, stride, 0);
  gl.enableVertexAttribArray(colLoc);
  gl.vertexAttribPointer(colLoc, 3, gl.FLOAT, false, stride, 2 * Float32Array.BYTES_PER_ELEMENT);

  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.finish();

  gl.deleteBuffer(buffer);
  gl.deleteProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  return true;
};

/**
 * 1. Geometry & DOMRect Diagnostics
 */
export const runGeometryDiagnostic = async (
  t: PoisoningTranslations,
  onLog: (msg: string) => void,
  onProgress: (p: number) => void
): Promise<DiagnosticResult> => {
  const startedAt = performance.now();
  const logs: string[] = [];
  const probes: ProbeEvidence[] = [];
  const log = (msg: string) => {
    logs.push(msg);
    onLog(msg);
  };

  log(t.testing_geometry || 'Testing high-frequency nested geometry measurements and poisoning...');
  onProgress(0);

  const realm = createCleanRealm();
  try {
    // 1. Deep Hook detection via Clean Realm
    const cleanElemProto = (realm.win as unknown as { Element?: typeof Element } | null)?.Element?.prototype;
    const cleanRangeProto = (realm.win as unknown as { Range?: typeof Range } | null)?.Range?.prototype;

    const hookChecks = [
      inspectNativeMethod(Element.prototype, 'getBoundingClientRect', {
        cleanRealmProto: cleanElemProto,
        label: 'Element.getBoundingClientRect'
      }),
      inspectNativeMethod(Element.prototype, 'getClientRects', {
        cleanRealmProto: cleanElemProto,
        label: 'Element.getClientRects'
      }),
      inspectNativeMethod(Range.prototype, 'getBoundingClientRect', {
        cleanRealmProto: cleanRangeProto,
        label: 'Range.getBoundingClientRect'
      })
    ];

    const hookedOnes = hookChecks.filter((h) => h.hooked);
    if (hookedOnes.length > 0) {
      const msg = t.rects_hooked || '❌ Suspicious Proxy/Hook detected on getBoundingClientRect or getClientRects methods.';
      log(msg);
      probes.push({
        id: 'geometry_hook_integrity',
        module: 'geometry',
        label: t.probe_geometry_hook_label || 'DOMRect API Integrity',
        status: 'poisoned',
        confidence: 'high',
        critical: true,
        detail: `${msg} (${hookedOnes.map((h) => `${h.method}:${h.reasons.join('+')}`).join('; ')})`,
        metrics: {
          hookedMethods: hookedOnes.map((h) => h.method).join(', '),
          cleanRealmChecked: Boolean(cleanElemProto)
        }
      });
    } else {
      probes.push({
        id: 'geometry_hook_integrity',
        module: 'geometry',
        label: t.probe_geometry_hook_label || 'DOMRect API Integrity',
        status: 'clean',
        confidence: cleanElemProto ? 'high' : 'medium',
        critical: true,
        detail: t.geometry_stable || 'DOMRect prototype descriptors match clean browser realm.',
        metrics: {
          inspectedMethods: 3,
          cleanRealmChecked: Boolean(cleanElemProto)
        }
      });
    }

    onProgress(30);
    await new Promise<void>((resolve) => setTimeout(resolve, 40));

    // 2. High-frequency nested 3D SVG DOMRect & ClientRects measurements
    const container = document.createElement('div');
    container.style.cssText =
      'position:absolute;top:-9999px;left:-9999px;width:500px;height:500px;perspective:1000px;transform-style:preserve-3d;visibility:hidden;pointer-events:none;';
    const nested3D = document.createElement('div');
    nested3D.style.cssText =
      'width:100%;height:100%;transform:rotateX(45deg) rotateY(30deg) translateZ(50px);transform-style:preserve-3d;';
    const svgNS = 'http://www.w3.org/2000/svg';
    const svgEl = document.createElementNS(svgNS, 'svg');
    svgEl.setAttribute('width', '300');
    svgEl.setAttribute('height', '300');
    svgEl.style.cssText = 'transform:scale(1.5) translate3d(10px,20px,30px);';
    const path = document.createElementNS(svgNS, 'path');
    path.setAttribute('d', 'M10 10 H 90 V 90 H 10 Z');
    path.setAttribute('fill', 'blue');
    svgEl.appendChild(path);
    nested3D.appendChild(svgEl);
    container.appendChild(nested3D);
    document.body.appendChild(container);

    onProgress(60);
    await new Promise<void>((resolve) => setTimeout(resolve, 40));

    let maxDelta = 0;
    let rectsFarbled = false;
    let clientRectsFarbled = false;
    const measurements: { left: number; top: number; width: number; height: number }[] = [];

    try {
      for (let i = 0; i < 12; i++) {
        const r = path.getBoundingClientRect();
        measurements.push({ left: r.left, top: r.top, width: r.width, height: r.height });
        await new Promise<void>((resolve) => setTimeout(resolve, 10));
      }

      const first = measurements[0];
      for (let i = 1; i < measurements.length; i++) {
        const cur = measurements[i];
        const d = Math.max(
          Math.abs(cur.left - first.left),
          Math.abs(cur.top - first.top),
          Math.abs(cur.width - first.width),
          Math.abs(cur.height - first.height)
        );
        if (d > maxDelta) maxDelta = d;
        if (d > 0.00001) {
          rectsFarbled = true;
          log(
            (t.geometry_jitter_log || '❌ Jitter detected at read {i}: [{firstLeft}, {firstTop}] != [{curLeft}, {curTop}]')
              .replace('{i}', String(i))
              .replace('{firstLeft}', first.left.toFixed(6))
              .replace('{firstTop}', first.top.toFixed(6))
              .replace('{curLeft}', cur.left.toFixed(6))
              .replace('{curTop}', cur.top.toFixed(6))
          );
        }
      }

      if (rectsFarbled) {
        log(
          t.rect_farbling_detected ||
            '❌ ClientRects/DOMRect Farbling detected (getBoundingClientRect measurements fluctuate dynamically in static state, typical of Brave or Cromite).'
        );
      } else {
        log(t.getBoundingClientRect_stable || '✅ High-precision consecutive getBoundingClientRect measurements are perfectly stable.');
      }

      const clientRectsMeasurements: { left: number; top: number }[] = [];
      for (let i = 0; i < 12; i++) {
        const list = path.getClientRects();
        if (list.length > 0) {
          clientRectsMeasurements.push({ left: list[0].left, top: list[0].top });
        }
        await new Promise<void>((resolve) => setTimeout(resolve, 10));
      }
      if (clientRectsMeasurements.length > 0) {
        const firstCR = clientRectsMeasurements[0];
        for (let i = 1; i < clientRectsMeasurements.length; i++) {
          const curCR = clientRectsMeasurements[i];
          const d = Math.max(Math.abs(curCR.left - firstCR.left), Math.abs(curCR.top - firstCR.top));
          if (d > maxDelta) maxDelta = d;
          if (d > 0.00001) {
            clientRectsFarbled = true;
          }
        }
        if (clientRectsFarbled) {
          log(t.getClientRects_mismatch || '❌ getClientRects measurements fluctuate dynamically.');
        } else {
          log(t.getClientRects_stable || '✅ High-precision getClientRects measurements are perfectly stable.');
        }
      }
    } finally {
      if (document.body.contains(container)) {
        document.body.removeChild(container);
      }
    }

    const stabilityPoisoned = rectsFarbled || clientRectsFarbled;
    probes.push({
      id: 'geometry_domrect_stability',
      module: 'geometry',
      label: t.probe_geometry_rect_label || 'Nested 3D DOMRect Stability',
      status: stabilityPoisoned ? 'poisoned' : 'clean',
      confidence: 'high',
      critical: true,
      detail: stabilityPoisoned
        ? t.rect_farbling_detected || 'Dynamic DOMRect/ClientRects farbling jitter detected.'
        : t.geometry_stable || 'High-precision DOMRect and getClientRects readings are identical.',
      metrics: {
        iterations: 12,
        maxDeltaPx: Number(maxDelta.toFixed(6)),
        widthPx: Number((measurements[0]?.width ?? 0).toFixed(3))
      }
    });
  } finally {
    realm.cleanup();
  }

  onProgress(100);
  const verdict = summarizeModuleVerdict(probes);
  log(
    verdict.status === 'poisoned'
      ? t.poisoned_log || '⚠️ Environment is likely poisoned (Noise Injection detected).'
      : t.geometry_stable || '✅ Geometry boundaries and DOMRect measurements are perfectly stable, no farbling detected.'
  );

  return {
    module: 'geometry',
    status: verdict.status,
    confidence: verdict.confidence,
    probes,
    logs,
    durationMs: Math.round(performance.now() - startedAt),
    timestamp: Date.now()
  };
};

/**
 * 2. Fonts & Font Farbling Diagnostics
 */
export const runFontDiagnostic = async (
  t: PoisoningTranslations,
  onLog: (msg: string) => void,
  onProgress: (p: number) => void
): Promise<DiagnosticResult> => {
  const startedAt = performance.now();
  const logs: string[] = [];
  const probes: ProbeEvidence[] = [];
  const log = (msg: string) => {
    logs.push(msg);
    onLog(msg);
  };

  log(t.testing_fonts || 'Testing font widths and Font Farbling...');
  onProgress(0);

  const realm = createCleanRealm();
  try {
    // 1. Deep Hook detection on document.fonts
    let fontApiHooked = false;
    try {
      const fontsProto = Object.getPrototypeOf(document.fonts) as object | null;
      const cleanFontSetProto = (realm.win?.document?.fonts
        ? Object.getPrototypeOf(realm.win.document.fonts)
        : null) as object | null;
      const resForEach = inspectNativeMethod(document.fonts, 'forEach', {
        prototypeObj: fontsProto,
        cleanRealmProto: cleanFontSetProto,
        label: 'FontFaceSet.forEach'
      });
      const resValues = inspectNativeMethod(document.fonts, 'values', {
        prototypeObj: fontsProto,
        cleanRealmProto: cleanFontSetProto,
        label: 'FontFaceSet.values'
      });
      fontApiHooked = resForEach.hooked || resValues.hooked;
      if (fontApiHooked) {
        log(t.fonts_hooked || '❌ Suspicious Proxy/Hook detected on core Font/Document APIs.');
      }
    } catch {
      // Ignore
    }

    probes.push({
      id: 'fonts_hook_integrity',
      module: 'fonts',
      label: t.probe_fonts_hook_label || 'FontFaceSet API Integrity',
      status: fontApiHooked ? 'poisoned' : 'clean',
      confidence: realm.win ? 'high' : 'medium',
      critical: true,
      detail: fontApiHooked
        ? t.fonts_hooked || 'Hook detected on document.fonts API.'
        : t.font_widths_stable || 'document.fonts prototype descriptors match clean realm.',
      metrics: {
        cleanRealmChecked: Boolean(realm.win)
      }
    });

    onProgress(20);
    await new Promise<void>((resolve) => setTimeout(resolve, 40));

    // 2. Local font query interface check (queryLocalFonts)
    log(t.testing_font_query || 'Detecting local font query interface (queryLocalFonts)...');
    const queryLocalFontsFn =
      (window as unknown as { queryLocalFonts?: () => unknown }).queryLocalFonts ||
      (navigator as unknown as { queryLocalFonts?: () => unknown }).queryLocalFonts;
    if (queryLocalFontsFn) {
      const qlfInspect = inspectNativeMethod(window, 'queryLocalFonts', {
        cleanRealmProto: realm.win,
        label: 'queryLocalFonts'
      });
      if (qlfInspect.hooked) {
        log(t.query_local_fonts_hooked || '❌ Suspicious Proxy/Hook detected on queryLocalFonts API.');
        probes.push({
          id: 'fonts_local_query',
          module: 'fonts',
          label: t.probe_fonts_local_label || 'Local Font Query Access',
          status: 'poisoned',
          confidence: 'high',
          critical: false,
          detail: t.query_local_fonts_hooked || 'queryLocalFonts API appears hooked.'
        });
      } else {
        log(t.font_query_allowed || '✅ Local Font Query (queryLocalFonts) is accessible or behaves normally.');
        probes.push({
          id: 'fonts_local_query',
          module: 'fonts',
          label: t.probe_fonts_local_label || 'Local Font Query Access',
          status: 'clean',
          confidence: 'medium',
          critical: false,
          detail: t.font_query_allowed || 'queryLocalFonts is exposed natively.'
        });
      }
    } else {
      log(t.query_local_fonts_unsupported || 'ℹ️ queryLocalFonts is not supported or is disabled by browser security model.');
      probes.push({
        id: 'fonts_local_query',
        module: 'fonts',
        label: t.probe_fonts_local_label || 'Local Font Query Access',
        status: 'restricted',
        confidence: 'medium',
        critical: false,
        detail: t.query_local_fonts_unsupported || 'queryLocalFonts unavailable in this browser security context.'
      });
    }

    onProgress(45);
    await new Promise<void>((resolve) => setTimeout(resolve, 40));

    // 3. High-precision font width fluctuation & shielding detection
    const container = document.createElement('div');
    container.style.cssText =
      'position:absolute;top:-9999px;left:-9999px;visibility:hidden;pointer-events:none;white-space:nowrap;font-size:72px;font-family:"Times New Roman", Times, serif;';
    const span = document.createElement('span');
    span.textContent = 'Farbling Jitter Check: High-Precision Font Widths Fluctuation Testing !!! @#$%^&*()';
    container.appendChild(span);
    document.body.appendChild(container);

    const measurements: number[] = [];
    let jitterDetected = false;
    let maxJitterPx = 0;

    let wSans = 0;
    let wSerif = 0;
    let wMono = 0;
    let shieldingDetected = false;

    try {
      for (let i = 0; i < 12; i++) {
        measurements.push(span.getBoundingClientRect().width);
        await new Promise<void>((resolve) => setTimeout(resolve, 12));
      }

      const firstW = measurements[0];
      for (let i = 1; i < measurements.length; i++) {
        const delta = Math.abs(measurements[i] - firstW);
        if (delta > maxJitterPx) maxJitterPx = delta;
        if (delta > 0.00001) {
          jitterDetected = true;
          log(
            '❌ ' +
              (t.font_jitter_log || 'Jitter at read {i}: {firstW} != {currentW}')
                .replace('{i}', String(i))
                .replace('{firstW}', String(firstW))
                .replace('{currentW}', String(measurements[i]))
          );
        }
      }

      if (jitterDetected) {
        log(
          t.font_farbling_detected ||
            '❌ Font Farbling detected (high-precision width measurement fluctuates in a static state, typical of Brave or Cromite).'
        );
      } else {
        log(t.font_widths_stable || '✅ High-precision width measurements are stable.');
      }

      probes.push({
        id: 'fonts_width_jitter',
        module: 'fonts',
        label: t.probe_fonts_jitter_label || 'Subpixel Font Width Stability',
        status: jitterDetected ? 'poisoned' : 'clean',
        confidence: 'high',
        critical: true,
        detail: jitterDetected
          ? t.font_farbling_detected || 'Static font width jitter detected.'
          : t.font_widths_stable || 'High-precision font width readings are stable.',
        metrics: {
          iterations: 12,
          maxJitterPx: Number(maxJitterPx.toFixed(6)),
          baselineWidthPx: Number(firstW.toFixed(3))
        }
      });

      onProgress(75);

      const measureFont = (family: string) => {
        const testSpan = document.createElement('span');
        testSpan.textContent = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*()';
        testSpan.style.fontFamily = family;
        container.appendChild(testSpan);
        const width = testSpan.getBoundingClientRect().width;
        container.removeChild(testSpan);
        return width;
      };

      wSans = measureFont('sans-serif');
      wSerif = measureFont('serif');
      wMono = measureFont('monospace');

      const wGeorgia = measureFont('Georgia, serif');
      const wImpact = measureFont('Impact, sans-serif');
      const wCourier = measureFont('Courier New, monospace');
      const wTimes = measureFont('Times New Roman, serif');
      const wArial = measureFont('Arial, sans-serif');
      const wFake = measureFont('NonexistentFakeFontAlphaOmega, sans-serif');

      log(
        (t.widths_measured_log || 'ℹ️ Widths measured: sans-serif={sans}, serif={serif}, monospace={mono}')
          .replace('{sans}', wSans.toFixed(2))
          .replace('{serif}', wSerif.toFixed(2))
          .replace('{mono}', wMono.toFixed(2))
      );
      log(
        (t.system_fonts_log || 'ℹ️ System fonts: Georgia={georgia}, Impact={impact}, Courier={courier}, Times={times}, Arial={arial}')
          .replace('{georgia}', wGeorgia.toFixed(2))
          .replace('{impact}', wImpact.toFixed(2))
          .replace('{courier}', wCourier.toFixed(2))
          .replace('{times}', wTimes.toFixed(2))
          .replace('{arial}', wArial.toFixed(2))
      );

      const hasDifferentSystemFonts =
        wGeorgia !== wFake || wImpact !== wFake || wCourier !== wFake || wTimes !== wFake;
      if (!hasDifferentSystemFonts || (wSans === wSerif && wSans === wMono)) {
        shieldingDetected = true;
        log(
          t.font_shielding_detected ||
            '❌ Font Shielding detected (all exotic fonts have identical widths to the fallback, local font database is blocked or spoofed).'
        );
      } else {
        log(t.font_differentiation_detected || '✅ Font differentiation detected (local font library access is active).');
      }

      probes.push({
        id: 'fonts_shielding_check',
        module: 'fonts',
        label: t.probe_fonts_shield_label || 'Font Family Differentiation',
        status: shieldingDetected ? 'poisoned' : 'clean',
        confidence: 'medium',
        critical: true,
        detail: shieldingDetected
          ? t.font_shielding_detected || 'All tested fonts collapse to identical fallback widths.'
          : t.font_differentiation_detected || 'Distinct metrics observed across font families.',
        metrics: {
          sansPx: Number(wSans.toFixed(2)),
          serifPx: Number(wSerif.toFixed(2)),
          monoPx: Number(wMono.toFixed(2))
        }
      });
    } finally {
      if (document.body.contains(container)) {
        document.body.removeChild(container);
      }
    }
  } finally {
    realm.cleanup();
  }

  onProgress(100);
  const verdict = summarizeModuleVerdict(probes);
  log(
    verdict.status === 'poisoned'
      ? t.poisoned_log || '⚠️ Environment is likely poisoned (Noise Injection detected).'
      : verdict.status === 'restricted'
        ? t.restricted_log || 'ℹ️ Some font capabilities are restricted by browser privacy policy.'
        : t.fonts_stable || '✅ Font rendering and measurements are stable, no Farbling jitter or retrieval shielding detected.'
  );

  return {
    module: 'fonts',
    status: verdict.status,
    confidence: verdict.confidence,
    probes,
    logs,
    durationMs: Math.round(performance.now() - startedAt),
    timestamp: Date.now()
  };
};

/**
 * 3. Media Devices Enumeration & ID Poisoning Diagnostics
 */
export const runMediaDiagnostic = async (
  t: PoisoningTranslations,
  onLog: (msg: string) => void,
  onProgress: (p: number) => void
): Promise<DiagnosticResult> => {
  const startedAt = performance.now();
  const logs: string[] = [];
  const probes: ProbeEvidence[] = [];
  const log = (msg: string) => {
    logs.push(msg);
    onLog(msg);
  };

  log(t.testing_media || 'Testing media device enumeration stability and proxy hooks...');
  onProgress(0);
  await new Promise<void>((resolve) => setTimeout(resolve, 40));

  if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
    const msg = t.media_not_supported || '⚠️ navigator.mediaDevices is not supported by your current browser environment.';
    log(msg);
    probes.push({
      id: 'media_api_access',
      module: 'media',
      label: t.probe_media_access_label || 'MediaDevices API Support',
      status: 'restricted',
      confidence: 'high',
      critical: true,
      detail: msg
    });
    onProgress(100);
    return {
      module: 'media',
      status: 'restricted',
      confidence: 'medium',
      probes,
      logs,
      durationMs: Math.round(performance.now() - startedAt),
      timestamp: Date.now()
    };
  }

  const realm = createCleanRealm();
  try {
    // 1. Deep Hook Detection
    const cleanMediaProto = (realm.win?.navigator?.mediaDevices
      ? Object.getPrototypeOf(realm.win.navigator.mediaDevices)
      : null) as object | null;
    const mediaProto = Object.getPrototypeOf(navigator.mediaDevices) as object | null;

    const enumInspect = inspectNativeMethod(navigator.mediaDevices, 'enumerateDevices', {
      expectedOnPrototype: true,
      prototypeObj: mediaProto,
      cleanRealmProto: cleanMediaProto,
      label: 'MediaDevices.enumerateDevices'
    });
    const gumInspect = inspectNativeMethod(navigator.mediaDevices, 'getUserMedia', {
      expectedOnPrototype: true,
      prototypeObj: mediaProto,
      cleanRealmProto: cleanMediaProto,
      label: 'MediaDevices.getUserMedia'
    });

    const hookDetected = enumInspect.hooked || gumInspect.hooked;
    if (hookDetected) {
      const msg = t.media_hooked || '❌ Suspicious Proxy/Hook detected on navigator.mediaDevices.enumerateDevices method.';
      log(msg);
      probes.push({
        id: 'media_hook_integrity',
        module: 'media',
        label: t.probe_media_hook_label || 'MediaDevices API Integrity',
        status: 'poisoned',
        confidence: 'high',
        critical: true,
        detail: `${msg} (${[...enumInspect.reasons, ...gumInspect.reasons].join(', ')})`
      });
    } else {
      probes.push({
        id: 'media_hook_integrity',
        module: 'media',
        label: t.probe_media_hook_label || 'MediaDevices API Integrity',
        status: 'clean',
        confidence: cleanMediaProto ? 'high' : 'medium',
        critical: true,
        detail: t.media_stable_reading || 'MediaDevices prototype methods match clean realm.'
      });
    }

    onProgress(35);

    interface SimpleDevice {
      kind: string;
      deviceId: string;
      groupId: string;
      label: string;
    }
    const runs: SimpleDevice[][] = [];
    let hasError = false;

    for (let i = 0; i < 5; i++) {
      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        runs.push(
          devices.map((d) => ({
            kind: d.kind,
            deviceId: d.deviceId,
            groupId: d.groupId || '',
            label: d.label
          }))
        );
      } catch {
        hasError = true;
      }
      await new Promise<void>((resolve) => setTimeout(resolve, 25));
      onProgress(35 + (i + 1) * 9);
    }

    if (hasError) {
      log(t.media_error || '⚠️ Error occurred while calling enumerateDevices.');
    }

    if (runs.length === 0 || runs[0].length === 0) {
      const msg = t.media_empty || 'ℹ️ No media devices found or media access permissions are not granted.';
      log(msg);
      probes.push({
        id: 'media_enum_stability',
        module: 'media',
        label: t.probe_media_stability_label || 'Device Enumeration Stability',
        status: 'restricted',
        confidence: 'medium',
        critical: !hookDetected,
        detail: msg,
        metrics: { runs: runs.length, deviceCount: 0 }
      });
    } else {
      const firstRun = runs[0];
      log((t.media_runs_log || '📊 Retrieved device list across consecutive queries ({count} runs).').replace('{count}', String(runs.length)));
      log(
        (t.media_initial_query_log || '🔍 Initial query: Found {count} devices ({devices})')
          .replace('{count}', String(firstRun.length))
          .replace('{devices}', firstRun.map((d) => `${d.kind}:${d.deviceId.substring(0, 6)}...`).join(', '))
      );

      let dynamicFluctuation = false;
      for (let i = 1; i < runs.length; i++) {
        const currentRun = runs[i];
        if (currentRun.length !== firstRun.length) {
          dynamicFluctuation = true;
          log(
            (t.media_run_count_changed || '❌ Run {i}: Device count changed from {firstCount} to {currentCount}.')
              .replace('{i}', String(i + 1))
              .replace('{firstCount}', String(firstRun.length))
              .replace('{currentCount}', String(currentRun.length))
          );
          break;
        }
        for (let j = 0; j < firstRun.length; j++) {
          if (
            firstRun[j].deviceId !== currentRun[j].deviceId ||
            firstRun[j].kind !== currentRun[j].kind ||
            firstRun[j].groupId !== currentRun[j].groupId
          ) {
            dynamicFluctuation = true;
            log(
              (t.media_run_device_changed || '❌ Run {i}: Device at index {index} changed from [{firstKind}:{firstId}] to [{currentKind}:{currentId}].')
                .replace('{i}', String(i + 1))
                .replace('{index}', String(j))
                .replace('{firstKind}', firstRun[j].kind)
                .replace('{firstId}', firstRun[j].deviceId.substring(0, 6))
                .replace('{currentKind}', currentRun[j].kind)
                .replace('{currentId}', currentRun[j].deviceId.substring(0, 6))
            );
            break;
          }
        }
        if (dynamicFluctuation) break;
      }

      if (dynamicFluctuation) {
        log(t.media_poisoned_detected || '❌ Media Device ID Farbling/Poisoning detected.');
      } else {
        log(t.media_stable_reading || '✅ High-frequency consecutive deviceId and order readings are perfectly stable.');
      }

      probes.push({
        id: 'media_enum_stability',
        module: 'media',
        label: t.probe_media_stability_label || 'Device Enumeration Stability',
        status: dynamicFluctuation ? 'poisoned' : 'clean',
        confidence: 'high',
        critical: true,
        detail: dynamicFluctuation
          ? t.media_poisoned_detected || 'Consecutive deviceId/groupId readings fluctuate.'
          : t.media_stable_reading || 'Consecutive deviceId/groupId readings are identical.',
        metrics: {
          runs: runs.length,
          deviceCount: firstRun.length
        }
      });

      // 3. Secure Baseline Vault
      try {
        const serializedFirstRun = JSON.stringify(firstRun.map((d) => ({ kind: d.kind, deviceId: d.deviceId })));
        const hasActualIdCurr = firstRun.some((d) => d.deviceId && d.deviceId !== 'default');
        const baselineRes = await verifyOrStoreBaseline('media_devices', serializedFirstRun);

        if (baselineRes.status === 'TAMPERED') {
          const reasonLog =
            baselineRes.reason === 'desync_storage'
              ? t.baseline_cross_storage_mismatch || '❌ Baseline Storage Desynchronization Detected!'
              : baselineRes.reason === 'anchor_mismatch'
                ? t.baseline_anchor_mismatch || '❌ Baseline Environment Anchor Mismatch!'
                : t.baseline_tamper_detected || '❌ Fingerprint Baseline Tampering Detected!';
          log(reasonLog);
          probes.push({
            id: 'media_baseline_vault',
            module: 'media',
            label: t.probe_media_baseline_label || 'Media Baseline Vault',
            status: 'poisoned',
            confidence: 'high',
            critical: true,
            detail: reasonLog,
            metrics: { vaultReason: baselineRes.reason || 'sig_invalid' }
          });
        } else if (baselineRes.status === 'FIRST_RUN') {
          const isSessionOnly = baselineRes.scope === 'session';
          const msg = isSessionOnly
            ? t.baseline_session_only_saved ||
              '🔒 Key persistence (IndexedDB) is unavailable; baseline is scoped to current session memory only and will recalibrate on reload.'
            : t.baseline_secure_saved || '🔒 Media Device baseline anchored and saved to dual-store vault.';
          log(msg);
          probes.push({
            id: 'media_baseline_vault',
            module: 'media',
            label: t.probe_media_baseline_label || 'Media Baseline Vault',
            status: 'clean',
            confidence: 'medium',
            critical: false,
            detail: msg,
            metrics: { vaultState: 'FIRST_RUN', vaultScope: baselineRes.scope || 'persistent' }
          });
        } else if (baselineRes.status === 'MISMATCH') {
          let isActualMismatch = true;
          if (baselineRes.storedBaseline) {
            try {
              const parsedStored: { kind: string; deviceId: string }[] = JSON.parse(baselineRes.storedBaseline);
              const hasActualIdPrev = parsedStored.some((d) => d.deviceId && d.deviceId !== 'default');
              if (!(hasActualIdPrev && hasActualIdCurr)) {
                isActualMismatch = false;
              }
            } catch {
              isActualMismatch = true;
            }
          }
          if (isActualMismatch) {
            const msg = t.media_persistent_mismatch || '❌ Persistent Device ID mismatch detected across sessions.';
            log(msg);
            probes.push({
              id: 'media_baseline_vault',
              module: 'media',
              label: t.probe_media_baseline_label || 'Media Baseline Vault',
              status: 'poisoned',
              confidence: 'high',
              critical: true,
              detail: msg,
              metrics: { vaultState: 'MISMATCH' }
            });
          } else {
            const msg = t.media_persistent_info_changed || 'ℹ️ Media device IDs differ due to permission/device state.';
            log(msg);
            probes.push({
              id: 'media_baseline_vault',
              module: 'media',
              label: t.probe_media_baseline_label || 'Media Baseline Vault',
              status: 'restricted',
              confidence: 'low',
              critical: false,
              detail: msg,
              metrics: { vaultState: 'PERMISSION_CHANGED' }
            });
          }
        } else {
          log(t.media_persistent_match || '✅ Current Media Device fingerprint matches originally stored baseline perfectly.');
          log(t.baseline_secure_verified || '🛡️ Baseline integrity tag and dual-storage consistency check passed.');
          probes.push({
            id: 'media_baseline_vault',
            module: 'media',
            label: t.probe_media_baseline_label || 'Media Baseline Vault',
            status: 'clean',
            confidence: 'high',
            critical: true,
            detail: t.media_persistent_match || 'Baseline integrity and device IDs verified across sessions.',
            metrics: { vaultState: 'MATCH' }
          });
        }
      } catch {
        // Ignore storage errors
      }
    }
  } finally {
    realm.cleanup();
  }

  onProgress(100);
  const verdict = summarizeModuleVerdict(probes);
  log(
    verdict.status === 'poisoned'
      ? t.poisoned_log || '⚠️ Environment is likely poisoned (Noise Injection detected).'
      : verdict.status === 'restricted'
        ? t.restricted_log || 'ℹ️ Media enumeration restricted or awaiting device permission.'
        : t.media_stable || '✅ Media device enumeration and deviceId hashes are stable, no poisoning or hooks detected.'
  );

  return {
    module: 'media',
    status: verdict.status,
    confidence: verdict.confidence,
    probes,
    logs,
    baselineKeys: ['media_devices'],
    durationMs: Math.round(performance.now() - startedAt),
    timestamp: Date.now()
  };
};

/**
 * 4. Render & Audio Diagnostics (Viewport, Canvas 2D + Pixel/LSB + Offscreen, WebGL2 Shader, Web Audio)
 */
export const runRenderAudioDiagnostic = async (
  t: PoisoningTranslations,
  onLog: (msg: string) => void,
  onProgress: (p: number) => void,
  canvasElement?: HTMLCanvasElement | null,
  webglElement?: HTMLCanvasElement | null
): Promise<DiagnosticResult> => {
  const startedAt = performance.now();
  const logs: string[] = [];
  const probes: ProbeEvidence[] = [];
  const log = (msg: string) => {
    logs.push(msg);
    onLog(msg);
  };

  log(t.start_log || 'Starting Canvas & WebGL Poisoning Test...');
  onProgress(0);

  const realm = createCleanRealm();
  try {
    // 1. Viewport & Screen Dimension Tampering
    log(t.testing_viewport || 'Testing Viewport & Screen Dimensions stability...');
    let viewportPoisoned = false;
    let lastW = window.innerWidth;
    let lastH = window.innerHeight;
    let lastAvailW = screen.availWidth;
    let lastAvailH = screen.availHeight;

    const probeDiv = document.createElement('div');
    probeDiv.style.cssText = 'position:fixed;top:0;left:0;width:100vw;height:100vh;visibility:hidden;pointer-events:none;z-index:-9999;';
    document.body.appendChild(probeDiv);
    let lastDivW = probeDiv.clientWidth;
    let lastDivH = probeDiv.clientHeight;

    try {
      for (let i = 0; i < 8; i++) {
        const currentW = window.innerWidth;
        const currentH = window.innerHeight;
        const currentAvailW = screen.availWidth;
        const currentAvailH = screen.availHeight;
        const currentDivW = probeDiv.clientWidth;
        const currentDivH = probeDiv.clientHeight;

        if (
          currentW !== lastW ||
          currentH !== lastH ||
          currentAvailW !== lastAvailW ||
          currentAvailH !== lastAvailH ||
          currentDivW !== lastDivW ||
          currentDivH !== lastDivH
        ) {
          viewportPoisoned = true;
          log(
            `${t.viewport_mismatch || '❌ Viewport dimension fluctuation detected:'} ` +
              `[W:${lastW}, H:${lastH}, Div:${lastDivW}x${lastDivH}] -> [W:${currentW}, H:${currentH}, Div:${currentDivW}x${currentDivH}]`
          );
        }
        lastW = currentW;
        lastH = currentH;
        lastAvailW = currentAvailW;
        lastAvailH = currentAvailH;
        lastDivW = currentDivW;
        lastDivH = currentDivH;

        onProgress(Math.min(20, (i + 1) * 2));
        await new Promise<void>((resolve) => setTimeout(resolve, 25));
      }
    } finally {
      if (document.body.contains(probeDiv)) {
        document.body.removeChild(probeDiv);
      }
    }

    log(
      viewportPoisoned
        ? t.viewport_poisoned || '❌ Viewport/Screen dimension tampering detected (dynamic noise/micro-fluctuations active).'
        : t.viewport_stable || '✅ Viewport and screen dimensions are stable, no dynamic dimension noise detected.'
    );
    probes.push({
      id: 'viewport_stability',
      module: 'render_audio',
      label: t.probe_viewport_label || 'Viewport & Screen Stability',
      status: viewportPoisoned ? 'poisoned' : 'clean',
      confidence: 'high',
      critical: true,
      detail: viewportPoisoned
        ? t.viewport_poisoned || 'Viewport dimensions fluctuated statically.'
        : t.viewport_stable || 'Viewport & screen geometry remained unchanged.',
      metrics: {
        viewport: `${lastW}x${lastH}`,
        availScreen: `${lastAvailW}x${lastAvailH}`
      }
    });

    // 2. Canvas 2D Hook Integrity & Pixel/LSB Forensics
    const cleanWin = realm.win as unknown as {
      HTMLCanvasElement?: typeof HTMLCanvasElement;
      CanvasRenderingContext2D?: typeof CanvasRenderingContext2D;
      WebGLRenderingContext?: typeof WebGLRenderingContext;
      WebGL2RenderingContext?: typeof WebGL2RenderingContext;
    } | null;

    const canvasHookChecks = [
      inspectNativeMethod(HTMLCanvasElement.prototype, 'toDataURL', {
        cleanRealmProto: cleanWin?.HTMLCanvasElement?.prototype,
        label: 'HTMLCanvasElement.toDataURL'
      }),
      inspectNativeMethod(HTMLCanvasElement.prototype, 'toBlob', {
        cleanRealmProto: cleanWin?.HTMLCanvasElement?.prototype,
        label: 'HTMLCanvasElement.toBlob'
      }),
      inspectNativeMethod(CanvasRenderingContext2D.prototype, 'getImageData', {
        cleanRealmProto: cleanWin?.CanvasRenderingContext2D?.prototype,
        label: 'CanvasRenderingContext2D.getImageData'
      })
    ];
    const hookedCanvasApis = canvasHookChecks.filter((h) => h.hooked);
    if (hookedCanvasApis.length > 0) {
      log(
        t.canvas_hook_detected ||
          `❌ Suspicious Proxy/Hook detected on Canvas APIs (${hookedCanvasApis.map((h) => h.method).join(', ')}).`
      );
    }
    probes.push({
      id: 'canvas_hook_integrity',
      module: 'render_audio',
      label: t.probe_canvas_hook_label || 'Canvas 2D API Integrity',
      status: hookedCanvasApis.length > 0 ? 'poisoned' : 'clean',
      confidence: cleanWin ? 'high' : 'medium',
      critical: true,
      detail:
        hookedCanvasApis.length > 0
          ? `${t.canvas_hook_detected || 'Canvas API hook detected'}: ${hookedCanvasApis.map((h) => h.method).join(', ')}`
          : 'toDataURL, toBlob, and getImageData descriptors match clean browser realm.',
      metrics: {
        cleanRealmChecked: Boolean(cleanWin),
        hookedCount: hookedCanvasApis.length
      }
    });

    const canvas = canvasElement || document.createElement('canvas');
    const cWidth = 200;
    const cHeight = 50;
    if (!canvasElement) {
      canvas.width = cWidth;
      canvas.height = cHeight;
    }
    const ctx = canvas.getContext('2d', { willReadFrequently: true });

    let lastDataUrlHash = '';
    let firstRawPixels: Uint8ClampedArray | null = null;
    let firstDataUrl = '';
    let canvasIterationPoisoned = false;
    let maxChangedPixels = 0;
    let maxChannelDelta = 0;
    let lsbRatioObserved = 0;
    let lsbNoiseDetected = false;
    let apiDesyncDetected = false;

    if (ctx) {
      log(t.testing_canvas || 'Testing 2D Canvas stability & pixel LSB forensics...');
      for (let i = 0; i < 6; i++) {
        drawCanvasScene(ctx, canvas.width || cWidth, canvas.height || cHeight, 0);
        const rawPixels = ctx.getImageData(0, 0, canvas.width || cWidth, canvas.height || cHeight).data;
        const dataURL = canvas.toDataURL();
        const hash = hashString(dataURL);

        if (i === 0) {
          firstRawPixels = new Uint8ClampedArray(rawPixels);
          firstDataUrl = dataURL;
        } else if (firstRawPixels) {
          const diff = analyzePixelBuffers(firstRawPixels, rawPixels);
          if (diff.changedPixels > 0) {
            canvasIterationPoisoned = true;
            maxChangedPixels = Math.max(maxChangedPixels, diff.changedPixels);
            maxChannelDelta = Math.max(maxChannelDelta, diff.maxDelta);
            lsbRatioObserved = Math.max(lsbRatioObserved, diff.lsbRatio);
            if (diff.pattern === 'lsb_noise') {
              lsbNoiseDetected = true;
            }
          }
        }

        if (i > 0 && hash !== lastDataUrlHash) {
          canvasIterationPoisoned = true;
          const mismatchTemplate = t.canvas_mismatch || '❌ 2D Canvas mismatch at iteration {i}: {lastHash} != {hash}';
          log(mismatchTemplate.replace('{i}', String(i)).replace('{lastHash}', lastDataUrlHash).replace('{hash}', hash));
        }

        lastDataUrlHash = hash;
        onProgress(Math.min(50, 22 + i * 4));
        await new Promise<void>((resolve) => setTimeout(resolve, 25));
      }

      // Cross-API pixel consistency: compare getImageData vs decoded toDataURL vs decoded toBlob
      if (firstRawPixels && firstDataUrl) {
        const decodedUrlPixels = await decodeDataUrlToPixels(firstDataUrl, canvas.width || cWidth, canvas.height || cHeight);
        if (decodedUrlPixels) {
          const urlDiff = analyzePixelBuffers(firstRawPixels, decodedUrlPixels);
          if (urlDiff.changedPixels > 0 && urlDiff.pattern === 'lsb_noise') {
            lsbNoiseDetected = true;
            apiDesyncDetected = true;
            maxChangedPixels = Math.max(maxChangedPixels, urlDiff.changedPixels);
            maxChannelDelta = Math.max(maxChannelDelta, urlDiff.maxDelta);
            lsbRatioObserved = Math.max(lsbRatioObserved, urlDiff.lsbRatio);
          } else if (urlDiff.changedPixels > 8 && urlDiff.maxDelta > 4) {
            apiDesyncDetected = true;
            maxChangedPixels = Math.max(maxChangedPixels, urlDiff.changedPixels);
            maxChannelDelta = Math.max(maxChannelDelta, urlDiff.maxDelta);
          }
        }

        const blob = await new Promise<Blob | null>((resolve) => {
          try {
            canvas.toBlob((b) => resolve(b), 'image/png');
          } catch {
            resolve(null);
          }
        });
        if (blob) {
          const decodedBlobPixels = await decodeBlobToPixels(blob, canvas.width || cWidth, canvas.height || cHeight);
          if (decodedBlobPixels) {
            const blobDiff = analyzePixelBuffers(firstRawPixels, decodedBlobPixels);
            if (blobDiff.changedPixels > 0 && blobDiff.pattern === 'lsb_noise') {
              lsbNoiseDetected = true;
              apiDesyncDetected = true;
              maxChangedPixels = Math.max(maxChangedPixels, blobDiff.changedPixels);
              maxChannelDelta = Math.max(maxChannelDelta, blobDiff.maxDelta);
              lsbRatioObserved = Math.max(lsbRatioObserved, blobDiff.lsbRatio);
            } else if (blobDiff.changedPixels > 8 && blobDiff.maxDelta > 4) {
              apiDesyncDetected = true;
              maxChangedPixels = Math.max(maxChangedPixels, blobDiff.changedPixels);
              maxChannelDelta = Math.max(maxChannelDelta, blobDiff.maxDelta);
            }
          }
        }
      }

      if (lsbNoiseDetected) {
        log(
          t.canvas_lsb_noise_detected ||
            `❌ Canvas LSB pixel noise detected: ${maxChangedPixels} pixels altered (max Δ=${maxChannelDelta}, LSB ratio=${Math.round(lsbRatioObserved * 100)}%).`
        );
      } else if (apiDesyncDetected) {
        log(
          t.canvas_api_desync_detected ||
            `❌ Canvas export API mismatch between getImageData, toDataURL, and toBlob (${maxChangedPixels} pixels differ, max Δ=${maxChannelDelta}).`
        );
      } else if (!canvasIterationPoisoned) {
        log(t.canvas_stable || '✅ 2D Canvas appears stable (no random noise).');
      }

      const canvasPixelPoisoned = canvasIterationPoisoned || lsbNoiseDetected || apiDesyncDetected;
      probes.push({
        id: 'canvas_pixel_forensics',
        module: 'render_audio',
        label: t.probe_canvas_pixel_label || 'Canvas 2D Pixel & LSB Diff',
        status: canvasPixelPoisoned ? 'poisoned' : 'clean',
        confidence: 'high',
        critical: true,
        detail: lsbNoiseDetected
          ? t.canvas_lsb_noise_detected || 'Low-bit LSB pixel perturbation detected across Canvas reads.'
          : apiDesyncDetected
            ? t.canvas_api_desync_detected || 'Mismatch between raw Canvas pixels and encoded exports.'
            : canvasIterationPoisoned
              ? 'Repeated Canvas draws yielded unstable pixels.'
              : t.canvas_stable || '2D Canvas raw pixels and encoded exports match identically.',
        metrics: {
          changedPixels: maxChangedPixels,
          maxDelta: maxChannelDelta,
          lsbRatioPct: Math.round(lsbRatioObserved * 100),
          hashPrefix: lastDataUrlHash.slice(0, 12)
        }
      });

      // OffscreenCanvas parity (main-thread + worker OffscreenCanvas when supported)
      if (typeof OffscreenCanvas !== 'undefined' && firstRawPixels) {
        try {
          const oc = new OffscreenCanvas(canvas.width || cWidth, canvas.height || cHeight);
          const ocCtx = oc.getContext('2d', { willReadFrequently: true });
          if (ocCtx) {
            drawCanvasScene(ocCtx, canvas.width || cWidth, canvas.height || cHeight, 0);
            const ocPixels = ocCtx.getImageData(0, 0, canvas.width || cWidth, canvas.height || cHeight).data;
            const ocDiff = analyzePixelBuffers(firstRawPixels, ocPixels);
            let workerMismatch = false;
            const ocParity = new OffscreenCanvas(120, 40);
            const ocParityCtx = ocParity.getContext('2d', { willReadFrequently: true });
            let mainParityHash = '';
            if (ocParityCtx) {
              mainParityHash = drawWorkerMatchingOffscreen(ocParityCtx);
            }
            const workerRes = await probeWorkerEnvironment();
            if (workerRes.data?.offscreenHash && mainParityHash && workerRes.data.offscreenHash !== mainParityHash) {
              workerMismatch = true;
            }

            const offscreenPoisoned = ocDiff.changedPixels > 12 || workerMismatch;
            if (offscreenPoisoned) {
              log(
                t.canvas_offscreen_mismatch ||
                  `❌ OffscreenCanvas / Worker Canvas rendering diverges from main Canvas 2D (${ocDiff.changedPixels} px diff).`
              );
            }
            probes.push({
              id: 'canvas_offscreen_parity',
              module: 'render_audio',
              label: t.probe_canvas_offscreen_label || 'OffscreenCanvas & Worker Parity',
              status: offscreenPoisoned ? 'poisoned' : 'clean',
              confidence: workerRes.data?.offscreenHash ? 'high' : 'medium',
              critical: false,
              detail: offscreenPoisoned
                ? t.canvas_offscreen_mismatch || 'OffscreenCanvas / Worker Canvas diverges from main document canvas.'
                : 'OffscreenCanvas and Worker context match main Canvas 2D output.',
              metrics: {
                changedPixels: ocDiff.changedPixels,
                workerVerified: Boolean(workerRes.data?.offscreenHash)
              }
            });
          }
        } catch {
          probes.push({
            id: 'canvas_offscreen_parity',
            module: 'render_audio',
            label: t.probe_canvas_offscreen_label || 'OffscreenCanvas & Worker Parity',
            status: 'restricted',
            confidence: 'low',
            critical: false,
            detail: 'OffscreenCanvas 2D context creation is restricted.'
          });
        }
      } else {
        probes.push({
          id: 'canvas_offscreen_parity',
          module: 'render_audio',
          label: t.probe_canvas_offscreen_label || 'OffscreenCanvas & Worker Parity',
          status: 'restricted',
          confidence: 'low',
          critical: false,
          detail: 'OffscreenCanvas API unavailable in this browser.'
        });
      }

      // Cross-session Canvas baseline check
      if (!canvasPixelPoisoned && lastDataUrlHash) {
        try {
          const baselineRes = await verifyOrStoreBaseline('canvas_2d', lastDataUrlHash);
          if (baselineRes.status === 'TAMPERED') {
            const msg =
              baselineRes.reason === 'desync_storage'
                ? t.baseline_cross_storage_mismatch || '❌ Baseline Storage Desynchronization Detected!'
                : baselineRes.reason === 'anchor_mismatch'
                  ? t.baseline_anchor_mismatch || '❌ Baseline Environment Anchor Mismatch!'
                  : t.baseline_tamper_detected || '❌ Fingerprint Baseline Tampering Detected!';
            log(msg);
            probes.push({
              id: 'canvas_baseline_vault',
              module: 'render_audio',
              label: t.probe_canvas_baseline_label || 'Canvas Baseline Vault',
              status: 'poisoned',
              confidence: 'high',
              critical: true,
              detail: msg,
              metrics: { vaultReason: baselineRes.reason || 'sig_invalid' }
            });
          } else if (baselineRes.status === 'FIRST_RUN') {
            const isSessionOnly = baselineRes.scope === 'session';
            const msg = isSessionOnly
              ? t.baseline_session_only_saved ||
                '🔒 Key persistence (IndexedDB) is unavailable; baseline is scoped to current session memory only and will recalibrate on reload.'
              : t.canvas_persistent_saved || '💾 Saved Canvas fingerprint baseline to secure vault.';
            log(msg);
            probes.push({
              id: 'canvas_baseline_vault',
              module: 'render_audio',
              label: t.probe_canvas_baseline_label || 'Canvas Baseline Vault',
              status: 'clean',
              confidence: 'medium',
              critical: false,
              detail: msg,
              metrics: { vaultState: 'FIRST_RUN', vaultScope: baselineRes.scope || 'persistent' }
            });
          } else if (baselineRes.status === 'MISMATCH') {
            const msg = t.canvas_persistent_mismatch || '❌ Canvas Persistent Seed Poisoning detected.';
            log(msg);
            probes.push({
              id: 'canvas_baseline_vault',
              module: 'render_audio',
              label: t.probe_canvas_baseline_label || 'Canvas Baseline Vault',
              status: 'poisoned',
              confidence: 'high',
              critical: true,
              detail: msg,
              metrics: { vaultState: 'MISMATCH' }
            });
          } else {
            log(t.canvas_persistent_match || '✅ Canvas fingerprint matches the stored baseline across sessions.');
            log(t.baseline_secure_verified || '🛡️ Baseline integrity tag and dual-storage consistency check passed.');
            probes.push({
              id: 'canvas_baseline_vault',
              module: 'render_audio',
              label: t.probe_canvas_baseline_label || 'Canvas Baseline Vault',
              status: 'clean',
              confidence: 'high',
              critical: true,
              detail: t.canvas_persistent_match || 'Canvas matches stored cross-session baseline.',
              metrics: { vaultState: 'MATCH' }
            });
          }
        } catch {
          // Ignore storage error
        }
      }
    } else {
      probes.push({
        id: 'canvas_pixel_forensics',
        module: 'render_audio',
        label: t.probe_canvas_pixel_label || 'Canvas 2D Pixel & LSB Diff',
        status: 'restricted',
        confidence: 'medium',
        critical: true,
        detail: '2D Canvas context creation was blocked or unavailable.'
      });
    }

    // 3. WebGL2 / WebGL1 Shader + readPixels Forensics
    const webgl = webglElement || document.createElement('canvas');
    if (!webglElement) {
      webgl.width = 200;
      webgl.height = 50;
    }
    const gl2 = webgl.getContext('webgl2', { preserveDrawingBuffer: true });
    const gl = gl2 || webgl.getContext('webgl', { preserveDrawingBuffer: true });

    if (gl) {
      const apiName = gl2 ? 'WebGL2' : 'WebGL1';
      log(`${t.testing_webgl || 'Testing WebGL stability...'} (${apiName})`);

      const glProto = gl2 ? WebGL2RenderingContext.prototype : WebGLRenderingContext.prototype;
      const cleanGlProto = gl2
        ? cleanWin?.WebGL2RenderingContext?.prototype
        : cleanWin?.WebGLRenderingContext?.prototype;

      const glReadInspect = inspectNativeMethod(glProto, 'readPixels', {
        cleanRealmProto: cleanGlProto,
        label: `${apiName}.readPixels`
      });
      const glParamInspect = inspectNativeMethod(glProto, 'getParameter', {
        cleanRealmProto: cleanGlProto,
        label: `${apiName}.getParameter`
      });

      let lastGlHash = '';
      let firstGlPixels: Uint8Array | null = null;
      let webglJitter = false;
      let glChangedPx = 0;

      for (let i = 0; i < 6; i++) {
        drawWebGLTriangleScene(gl);
        const w = gl.drawingBufferWidth || 200;
        const h = gl.drawingBufferHeight || 50;
        const pixelBuf = new Uint8Array(w * h * 4);
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixelBuf);
        const hash = hashByteArray(pixelBuf);

        if (i === 0) {
          firstGlPixels = new Uint8Array(pixelBuf);
        } else if (firstGlPixels) {
          const diff = analyzePixelBuffers(firstGlPixels, pixelBuf);
          if (diff.changedPixels > 0) {
            glChangedPx = Math.max(glChangedPx, diff.changedPixels);
          }
        }

        if (i > 0 && hash !== lastGlHash) {
          webglJitter = true;
          const mismatchTemplate = t.webgl_mismatch || '❌ WebGL mismatch at iteration {i}: {lastHash} != {hash}';
          log(mismatchTemplate.replace('{i}', String(i)).replace('{lastHash}', lastGlHash).replace('{hash}', hash));
        }
        lastGlHash = hash;
        onProgress(Math.min(78, 52 + i * 4));
        await new Promise<void>((resolve) => setTimeout(resolve, 25));
      }

      const glHooked = glReadInspect.hooked || glParamInspect.hooked;
      if (glHooked) {
        log(t.webgl_hook_detected || `❌ Suspicious Proxy/Hook detected on ${apiName} APIs.`);
      }

      let webglBaselineStatus = 'SKIPPED';
      let webglVaultPoisoned = false;
      let webglVaultMsg = '';

      if (!webglJitter && !glHooked && lastGlHash) {
        log(t.webgl_stable || '✅ WebGL appears stable (no random noise).');
        try {
          const baselineRes = await verifyOrStoreBaseline('webgl', lastGlHash);
          webglBaselineStatus = baselineRes.status;
          if (baselineRes.status === 'TAMPERED') {
            webglVaultPoisoned = true;
            webglVaultMsg =
              baselineRes.reason === 'desync_storage'
                ? t.baseline_cross_storage_mismatch || '❌ Baseline Storage Desynchronization Detected!'
                : baselineRes.reason === 'anchor_mismatch'
                  ? t.baseline_anchor_mismatch || '❌ Baseline Environment Anchor Mismatch!'
                  : t.baseline_tamper_detected || '❌ Fingerprint Baseline Tampering Detected!';
            log(webglVaultMsg);
          } else if (baselineRes.status === 'FIRST_RUN') {
            const msg =
              baselineRes.scope === 'session'
                ? t.baseline_session_only_saved ||
                  '🔒 Key persistence (IndexedDB) is unavailable; baseline is scoped to current session memory only and will recalibrate on reload.'
                : t.webgl_persistent_saved || '💾 Saved WebGL fingerprint baseline to secure vault.';
            log(msg);
          } else if (baselineRes.status === 'MISMATCH') {
            webglVaultPoisoned = true;
            webglVaultMsg = t.webgl_persistent_mismatch || '❌ WebGL Persistent Seed Poisoning detected.';
            log(webglVaultMsg);
          } else {
            log(t.webgl_persistent_match || '✅ WebGL fingerprint matches the stored baseline across sessions.');
          }
        } catch {
          // Ignore
        }
      }

      const webglPoisoned = glHooked || webglJitter || webglVaultPoisoned;
      probes.push({
        id: 'webgl2_shader_forensics',
        module: 'render_audio',
        label: t.probe_webgl_label || `${apiName} Shader & Baseline`,
        status: webglPoisoned ? 'poisoned' : 'clean',
        confidence: 'high',
        critical: true,
        detail: glHooked
          ? `${t.webgl_hook_detected || 'WebGL hook detected'}: ${[...glReadInspect.reasons, ...glParamInspect.reasons].join(', ')}`
          : webglVaultPoisoned
            ? webglVaultMsg
            : webglJitter
              ? 'WebGL shader readPixels buffer fluctuated across static frames.'
              : t.webgl_stable || `${apiName} triangle shader and readPixels buffer are deterministic.`,
        metrics: {
          context: apiName,
          changedPixels: glChangedPx,
          vaultState: webglBaselineStatus
        }
      });
    } else {
      probes.push({
        id: 'webgl2_shader_forensics',
        module: 'render_audio',
        label: t.probe_webgl_label || 'WebGL2 Shader & Baseline',
        status: 'restricted',
        confidence: 'medium',
        critical: false,
        detail: 'WebGL/WebGL2 context unavailable in this environment.'
      });
    }

    // 4. Web Audio Hook & Rendering Stability
    log(t.testing_audio || 'Testing Web Audio stability and latency...');
    const hookResult = checkAudioHooks(realm.win);
    if (hookResult.hooked) {
      log(t.audio_hooked || `❌ Suspicious Proxy/Hook detected on core Audio APIs (${hookResult.name}).`);
    }
    probes.push({
      id: 'audio_hook_integrity',
      module: 'render_audio',
      label: t.probe_audio_hook_label || 'Web Audio API Integrity',
      status: hookResult.hooked ? 'poisoned' : 'clean',
      confidence: realm.win ? 'high' : 'medium',
      critical: true,
      detail: hookResult.hooked
        ? `${t.audio_hooked || 'Audio hook detected'}: ${hookResult.name}`
        : 'AudioContext, OfflineAudioContext, and AudioBuffer descriptors match clean realm.',
      metrics: {
        cleanRealmChecked: Boolean(realm.win)
      }
    });

    let lastAudioHash = '';
    let audioJitter = false;
    let latencyAnomaly = false;
    let audioSampleCount = 0;

    for (let i = 0; i < 6; i++) {
      const samples = await renderAudio();
      if (samples) {
        audioSampleCount = samples.length;
        let sampleStr = '';
        for (let s = 0; s < samples.length; s += 4) {
          sampleStr += samples[s].toFixed(5) + ',';
        }
        const hash = hashString(sampleStr);
        if (i > 0 && hash !== lastAudioHash) {
          audioJitter = true;
          const audioMismatchTemplate = t.audio_mismatch || '❌ Audio buffer mismatch at iteration {i}: {lastAudioHash} != {hash}';
          log(audioMismatchTemplate.replace('{i}', String(i)).replace('{lastAudioHash}', lastAudioHash).replace('{hash}', hash));
        }
        lastAudioHash = hash;
      }
      onProgress(Math.min(98, 80 + i * 3));
      await new Promise<void>((resolve) => setTimeout(resolve, 25));
    }

    try {
      const extWindow = window as unknown as ExtendedWindow;
      const AudioContextClass = window.AudioContext || extWindow.webkitAudioContext;
      if (AudioContextClass) {
        const tempCtx = new AudioContextClass();
        const baseLat = tempCtx.baseLatency;
        const outLat = tempCtx.outputLatency;
        if (typeof baseLat === 'number' && (baseLat < 0 || baseLat > 2.0)) {
          latencyAnomaly = true;
          log((t.suspicious_base_latency || '❌ Suspicious baseLatency value: {baseLat}').replace('{baseLat}', String(baseLat)));
        }
        if (typeof outLat === 'number' && (outLat < 0 || outLat > 2.0)) {
          latencyAnomaly = true;
          log((t.suspicious_output_latency || '❌ Suspicious outputLatency value: {outLat}').replace('{outLat}', String(outLat)));
        }
        tempCtx.close().catch(() => {});
      }
    } catch {
      // Ignore context errors
    }

    let audioVaultPoisoned = false;
    let audioVaultMsg = '';
    let audioVaultState = 'SKIPPED';

    if (audioSampleCount === 0) {
      log(t.audio_unsupported || '⚠️ Audio Context rendering is blocked or unsupported.');
      probes.push({
        id: 'audio_waveform_latency',
        module: 'render_audio',
        label: t.probe_audio_render_label || 'OfflineAudio Waveform & Latency',
        status: 'restricted',
        confidence: 'medium',
        critical: false,
        detail: t.audio_unsupported || 'OfflineAudioContext unavailable or blocked.'
      });
    } else {
      if (!audioJitter && !latencyAnomaly && lastAudioHash) {
        log(t.audio_stable || '✅ Audio APIs stable, no waveform or latency tampering detected.');
        try {
          const baselineRes = await verifyOrStoreBaseline('audio', lastAudioHash);
          audioVaultState = baselineRes.status;
          if (baselineRes.status === 'TAMPERED') {
            audioVaultPoisoned = true;
            audioVaultMsg =
              baselineRes.reason === 'desync_storage'
                ? t.baseline_cross_storage_mismatch || '❌ Baseline Storage Desynchronization Detected!'
                : baselineRes.reason === 'anchor_mismatch'
                  ? t.baseline_anchor_mismatch || '❌ Baseline Environment Anchor Mismatch!'
                  : t.baseline_tamper_detected || '❌ Fingerprint Baseline Tampering Detected!';
            log(audioVaultMsg);
          } else if (baselineRes.status === 'FIRST_RUN') {
            const msg =
              baselineRes.scope === 'session'
                ? t.baseline_session_only_saved ||
                  '🔒 Key persistence (IndexedDB) is unavailable; baseline is scoped to current session memory only and will recalibrate on reload.'
                : t.audio_persistent_saved || '💾 Saved Audio fingerprint baseline to secure vault.';
            log(msg);
          } else if (baselineRes.status === 'MISMATCH') {
            audioVaultPoisoned = true;
            audioVaultMsg = t.audio_persistent_mismatch || '❌ Audio Persistent Seed Poisoning detected.';
            log(audioVaultMsg);
          } else {
            log(t.audio_persistent_match || '✅ Audio fingerprint matches the stored baseline across sessions.');
          }
        } catch {
          // Ignore
        }
      } else {
        log(t.audio_poisoned || '❌ Audio buffer or latency tampering detected (anti-fingerprinting active).');
      }

      const audioPoisoned = audioJitter || latencyAnomaly || audioVaultPoisoned;
      probes.push({
        id: 'audio_waveform_latency',
        module: 'render_audio',
        label: t.probe_audio_render_label || 'OfflineAudio Waveform & Latency',
        status: audioPoisoned ? 'poisoned' : 'clean',
        confidence: 'high',
        critical: true,
        detail: audioVaultPoisoned
          ? audioVaultMsg
          : audioPoisoned
            ? t.audio_poisoned || 'Audio buffer jitter or out-of-bounds latency detected.'
            : t.audio_stable || 'Audio rendering waveform and latency bounds are stable.',
        metrics: {
          samplesChecked: audioSampleCount,
          vaultState: audioVaultState
        }
      });
    }
  } finally {
    realm.cleanup();
  }

  onProgress(100);
  const verdict = summarizeModuleVerdict(probes);
  log(
    verdict.status === 'poisoned'
      ? t.poisoned_log || '⚠️ Environment is likely poisoned (Noise Injection detected).'
      : verdict.status === 'restricted'
        ? t.restricted_log || 'ℹ️ One or more rendering/audio capabilities are restricted.'
        : t.clean_log || '✅ Environment appears clean.'
  );

  return {
    module: 'render_audio',
    status: verdict.status,
    confidence: verdict.confidence,
    probes,
    logs,
    baselineKeys: ['canvas_2d', 'webgl', 'audio'],
    durationMs: Math.round(performance.now() - startedAt),
    timestamp: Date.now()
  };
};

/**
 * 5. Hardware Specifications, Worker Parity & Concurrency Diagnostics
 */
export const runHardwareDiagnostic = async (
  t: PoisoningTranslations,
  onLog: (msg: string) => void,
  onProgress: (p: number) => void,
  onBenchmarkData?: (data: BenchmarkResult[]) => void,
  onCoresDetected?: (cores: number) => void
): Promise<DiagnosticResult> => {
  const startedAt = performance.now();
  const logs: string[] = [];
  const probes: ProbeEvidence[] = [];
  const log = (msg: string) => {
    logs.push(msg);
    onLog(msg);
  };

  log(t.testing_hardware || 'Initializing Core Hardware Spec & Concurrency Detection...');
  onProgress(0);
  await new Promise<void>((resolve) => setTimeout(resolve, 40));
  onProgress(5);

  const realm = createCleanRealm();
  try {
    const navProto = Object.getPrototypeOf(navigator) as object | null;
    const cleanNavProto = (realm.win?.navigator ? Object.getPrototypeOf(realm.win.navigator) : null) as object | null;

    const hcInspect = inspectNativeMethod(navigator, 'hardwareConcurrency', {
      expectedOnPrototype: true,
      prototypeObj: navProto,
      cleanRealmProto: cleanNavProto,
      label: 'navigator.hardwareConcurrency'
    });
    const dmInspect = inspectNativeMethod(navigator, 'deviceMemory', {
      expectedOnPrototype: true,
      prototypeObj: navProto,
      cleanRealmProto: cleanNavProto,
      label: 'navigator.deviceMemory'
    });

    const hookDetected = hcInspect.hooked || dmInspect.hooked;
    if (hookDetected) {
      log(t.hardware_concurrency_hooked || '❌ Suspicious Proxy/Hook detected on hardwareConcurrency or deviceMemory properties.');
    }

    const declaredCores = navigator.hardwareConcurrency || 1;
    const declaredMemory = (navigator as unknown as { deviceMemory?: number }).deviceMemory || 0;

    probes.push({
      id: 'hardware_hook_integrity',
      module: 'hardware',
      label: t.probe_hw_hook_label || 'Hardware Descriptor Integrity',
      status: hookDetected ? 'poisoned' : 'clean',
      confidence: cleanNavProto ? 'high' : 'medium',
      critical: true,
      detail: hookDetected
        ? `${t.hardware_concurrency_hooked || 'Hook detected'}: ${[...hcInspect.reasons, ...dmInspect.reasons].join(', ')}`
        : 'hardwareConcurrency and deviceMemory descriptors match clean browser realm.',
      metrics: {
        declaredCores,
        declaredMemoryGb: declaredMemory || 'unknown',
        cleanRealmChecked: Boolean(cleanNavProto)
      }
    });

    const unknownText = t.hardware_unknown_spec || 'Unknown';
    const memoryString = declaredMemory ? `${declaredMemory} ${t.hardware_memory_gb || 'GB'}` : unknownText;
    log(
      (t.hardware_declared_specs || '📊 Declared Specs: CPU Cores = {cores}, Memory = {memory}')
        .replace('{cores}', String(declaredCores))
        .replace('{memory}', memoryString)
    );

    if (!window.Worker) {
      const msg = t.hardware_workers_not_supported || '⚠️ Web Workers are not supported in this browser, skipping benchmark.';
      log(msg);
      probes.push({
        id: 'hardware_worker_scaling',
        module: 'hardware',
        label: t.probe_hw_scaling_label || 'Worker Multithreading Scaling',
        status: 'restricted',
        confidence: 'medium',
        critical: true,
        detail: msg
      });
      onProgress(100);
      const verdict = summarizeModuleVerdict(probes);
      return {
        module: 'hardware',
        status: verdict.status,
        confidence: verdict.confidence,
        probes,
        logs,
        durationMs: Math.round(performance.now() - startedAt),
        timestamp: Date.now()
      };
    }

    // Worker Navigator Parity Check (detects main-thread-only spoofing)
    const workerRes = await probeWorkerEnvironment();
    if (!workerRes.supported || workerRes.blocked || !workerRes.data) {
      const msg = t.csp_block_detected || '⚠️ Content Security Policy (CSP) blocked Web Worker creation. Skipping hardware benchmarking to prevent false positives.';
      log(msg);
      probes.push({
        id: 'hardware_worker_parity',
        module: 'hardware',
        label: t.probe_hw_worker_parity_label || 'Worker vs Main Hardware Parity',
        status: 'restricted',
        confidence: 'medium',
        critical: true,
        detail: msg
      });
      onProgress(100);
      const verdict = summarizeModuleVerdict(probes);
      return {
        module: 'hardware',
        status: verdict.status,
        confidence: verdict.confidence,
        probes,
        logs,
        durationMs: Math.round(performance.now() - startedAt),
        timestamp: Date.now()
      };
    }

    const hwParityMismatch =
      (workerRes.data.hardwareConcurrency > 0 && workerRes.data.hardwareConcurrency !== declaredCores) ||
      (declaredMemory > 0 && workerRes.data.deviceMemory > 0 && workerRes.data.deviceMemory !== declaredMemory);

    probes.push({
      id: 'hardware_worker_parity',
      module: 'hardware',
      label: t.probe_hw_worker_parity_label || 'Worker vs Main Hardware Parity',
      status: hwParityMismatch ? 'poisoned' : 'clean',
      confidence: 'high',
      critical: true,
      detail: hwParityMismatch
        ? `Main thread (${declaredCores} cores / ${declaredMemory}GB) disagrees with Worker (${workerRes.data.hardwareConcurrency} cores / ${workerRes.data.deviceMemory}GB).`
        : 'Dedicated Worker hardware specs match main-thread navigator properties.',
      metrics: {
        mainCores: declaredCores,
        workerCores: workerRes.data.hardwareConcurrency,
        workerMemoryGb: workerRes.data.deviceMemory || 'unknown'
      }
    });

    // Multi-threading benchmark
    const concurrencyLevels = [1, 2, 4, 8, 12, 16];
    const durationMs = 55;
    const tempResults: BenchmarkResult[] = [];
    let baseOps = 1;

    for (let cIdx = 0; cIdx < concurrencyLevels.length; cIdx++) {
      const c = concurrencyLevels[cIdx];
      onProgress(12 + Math.floor((cIdx / concurrencyLevels.length) * 76));
      log((t.hardware_testing_concurrency || 'Benchmarking with Web Worker concurrency: {concurrency}...').replace('{concurrency}', String(c)));

      const runConcurrency = (C: number, duration: number): Promise<number> => {
        return new Promise((resolve, reject) => {
          const workers: Worker[] = [];
          let completedCount = 0;
          let totalOps = 0;
          const blob = new Blob([cpuBenchmarkWorkerCode], { type: 'application/javascript' });
          const workerUrl = URL.createObjectURL(blob);

          try {
            for (let i = 0; i < C; i++) {
              const worker = new Worker(workerUrl);
              worker.onmessage = (e) => {
                totalOps += Number(e.data) || 0;
                completedCount++;
                worker.terminate();
                if (completedCount === C) {
                  URL.revokeObjectURL(workerUrl);
                  resolve(totalOps);
                }
              };
              worker.onerror = () => {
                completedCount++;
                worker.terminate();
                if (completedCount === C) {
                  URL.revokeObjectURL(workerUrl);
                  resolve(totalOps);
                }
              };
              workers.push(worker);
            }
            workers.forEach((w) => w.postMessage(duration));
          } catch (err) {
            URL.revokeObjectURL(workerUrl);
            workers.forEach((w) => {
              try {
                w.terminate();
              } catch {
                // Ignore
              }
            });
            reject(err);
          }
        });
      };

      const ops = await runConcurrency(c, durationMs);
      if (c === 1) baseOps = ops || 1;
      const speedup = ops / baseOps;
      tempResults.push({ concurrency: c, ops, speedup });

      log(
        (t.hardware_concurrency_completed || '   -> Concurrency {concurrency}: Completed {ops} ops, Relative speedup: {speedup}x')
          .replace('{concurrency}', String(c))
          .replace('{ops}', ops.toLocaleString())
          .replace('{speedup}', speedup.toFixed(2))
      );
      await new Promise<void>((resolve) => setTimeout(resolve, 20));
    }

    if (onBenchmarkData) onBenchmarkData(tempResults);
    onProgress(92);

    const maxSpeedupResult = tempResults.reduce((max, r) => (r.speedup > max.speedup ? r : max), tempResults[0]);
    const maxSpeedup = maxSpeedupResult.speedup;
    const threshold = maxSpeedup * 0.82;

    let detected = 1;
    for (const r of tempResults) {
      if (r.speedup >= threshold) {
        detected = r.concurrency;
        break;
      }
    }

    if (detected === 12 && maxSpeedupResult.concurrency === 16 && maxSpeedupResult.speedup > 10) {
      detected = 16;
    } else if (detected === 8 && maxSpeedupResult.concurrency === 12 && maxSpeedupResult.speedup > 8) {
      detected = 12;
    } else if (detected === 4 && maxSpeedupResult.concurrency === 8 && maxSpeedupResult.speedup > 5.5) {
      detected = 8;
    } else if (detected === 2 && maxSpeedupResult.concurrency === 4 && maxSpeedupResult.speedup > 2.8) {
      detected = 4;
    }

    if (onCoresDetected) onCoresDetected(detected);

    log(
      (t.hardware_benchmark_complete || '📈 Multi-threading Benchmark Complete. Max speedup: {speedup}x, Calculated saturation threshold: ~{detected} threads.')
        .replace('{speedup}', maxSpeedup.toFixed(2))
        .replace('{detected}', String(detected))
    );

    let scalingPoisoned = false;
    let scalingMsg = t.hardware_concurrency_normal || '✅ Multi-threaded scaling performance matches declared CPU core count.';
    if (maxSpeedup >= declaredCores * 1.35 && declaredCores <= 8) {
      scalingPoisoned = true;
      scalingMsg = (t.hardware_concurrency_suspicious || '❌ Concurrency mismatch detected.')
        .replace('{declared}', String(declaredCores))
        .replace('{detected}', maxSpeedup.toFixed(1));
    } else if (declaredCores >= 8 && detected <= 4 && maxSpeedup < 4.5) {
      scalingPoisoned = true;
      scalingMsg = (t.hardware_performance_capped || '❌ Performance severely capped.')
        .replace('{declared}', String(declaredCores))
        .replace('{detected}', String(detected))
        .replace('{speedup}', maxSpeedup.toFixed(1));
    }
    log(scalingMsg);

    probes.push({
      id: 'hardware_worker_scaling',
      module: 'hardware',
      label: t.probe_hw_scaling_label || 'Worker Multithreading Scaling',
      status: scalingPoisoned ? 'poisoned' : 'clean',
      confidence: scalingPoisoned ? 'high' : 'medium',
      critical: true,
      detail: scalingMsg,
      metrics: {
        declaredCores,
        saturationThreads: detected,
        maxSpeedupX: Number(maxSpeedup.toFixed(2))
      }
    });
  } finally {
    realm.cleanup();
  }

  onProgress(100);
  const verdict = summarizeModuleVerdict(probes);
  log(
    verdict.status === 'poisoned'
      ? t.poisoned_log || '⚠️ Environment is likely poisoned (Noise Injection detected).'
      : t.hardware_concurrency_normal || '✅ Multi-threaded scaling performance matches declared CPU core count.'
  );

  return {
    module: 'hardware',
    status: verdict.status,
    confidence: verdict.confidence,
    probes,
    logs,
    durationMs: Math.round(performance.now() - startedAt),
    timestamp: Date.now()
  };
};

/**
 * 6. Geolocation API Hook & Noise Consistency Diagnostics
 */
export const runGeolocationDiagnostic = async (
  t: PoisoningTranslations,
  onLog: (msg: string) => void,
  onProgress: (p: number) => void
): Promise<DiagnosticResult> => {
  const startedAt = performance.now();
  const logs: string[] = [];
  const probes: ProbeEvidence[] = [];
  const log = (msg: string) => {
    logs.push(msg);
    onLog(msg);
  };

  log(t.testing_geolocation || 'Testing Geolocation API hooks and positional noise consistency...');
  onProgress(0);

  if (!('geolocation' in navigator)) {
    const msg = t.geo_not_supported || 'ℹ️ Geolocation API is not supported in this environment.';
    log(msg);
    probes.push({
      id: 'geo_api_support',
      module: 'geolocation',
      label: t.probe_geo_support_label || 'Geolocation API Support',
      status: 'restricted',
      confidence: 'high',
      critical: true,
      detail: msg
    });
    onProgress(100);
    return {
      module: 'geolocation',
      status: 'restricted',
      confidence: 'medium',
      probes,
      logs,
      durationMs: Math.round(performance.now() - startedAt),
      timestamp: Date.now()
    };
  }

  const realm = createCleanRealm();
  try {
    const geoProto = Object.getPrototypeOf(navigator.geolocation) as object | null;
    const cleanGeoProto = (realm.win?.navigator?.geolocation
      ? Object.getPrototypeOf(realm.win.navigator.geolocation)
      : null) as object | null;

    const getCurInspect = inspectNativeMethod(navigator.geolocation, 'getCurrentPosition', {
      expectedOnPrototype: true,
      prototypeObj: geoProto,
      cleanRealmProto: cleanGeoProto,
      label: 'Geolocation.getCurrentPosition'
    });
    const watchInspect = inspectNativeMethod(navigator.geolocation, 'watchPosition', {
      expectedOnPrototype: true,
      prototypeObj: geoProto,
      cleanRealmProto: cleanGeoProto,
      label: 'Geolocation.watchPosition'
    });

    const ownOverride =
      getCurInspect.reasons.includes('own_property_shadowing') ||
      watchInspect.reasons.includes('own_property_shadowing');

    if (ownOverride) {
      log(
        t.geo_own_property ||
          '❌ getCurrentPosition/watchPosition exists as an own property on navigator.geolocation instead of the prototype chain.'
      );
    }
    const geoHooked = getCurInspect.hooked || watchInspect.hooked;
    if (geoHooked) {
      log(t.geo_hooked || '❌ Suspicious Proxy/Hook detected on getCurrentPosition or watchPosition.');
    }

    probes.push({
      id: 'geo_hook_integrity',
      module: 'geolocation',
      label: t.probe_geo_hook_label || 'Geolocation API Integrity',
      status: geoHooked ? 'poisoned' : 'clean',
      confidence: cleanGeoProto ? 'high' : 'medium',
      critical: true,
      detail: geoHooked
        ? `${t.geo_hooked || 'Geolocation method hook detected'} (${[...getCurInspect.reasons, ...watchInspect.reasons].join(', ')})`
        : 'getCurrentPosition and watchPosition match native clean realm descriptors.',
      metrics: {
        cleanRealmChecked: Boolean(cleanGeoProto)
      }
    });

    onProgress(25);

    let permissionState: PermissionState | 'unsupported' = 'unsupported';
    try {
      if (navigator.permissions?.query) {
        const status = await navigator.permissions.query({ name: 'geolocation' as PermissionName });
        permissionState = status.state;
      }
    } catch {
      // Ignore
    }

    if (permissionState === 'denied') {
      const msg = t.geo_permission_denied || 'ℹ️ Geolocation permission is denied; skipping live positional sampling.';
      log(msg);
      probes.push({
        id: 'geo_permission_drift',
        module: 'geolocation',
        label: t.probe_geo_drift_label || 'Positional Drift & Noise',
        status: 'restricted',
        confidence: 'medium',
        critical: !geoHooked,
        detail: msg,
        metrics: { permissionState }
      });
      onProgress(100);
      const verdict = summarizeModuleVerdict(probes);
      return {
        module: 'geolocation',
        status: verdict.status,
        confidence: verdict.confidence,
        probes,
        logs,
        durationMs: Math.round(performance.now() - startedAt),
        timestamp: Date.now()
      };
    }

    const haversineMeters = (lat1: number, lon1: number, lat2: number, lon2: number): number => {
      const R = 6371000;
      const toRad = (d: number) => (d * Math.PI) / 180;
      const dLat = toRad(lat2 - lat1);
      const dLon = toRad(lon2 - lon1);
      const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
      return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
    };

    const samples: { lat: number; lon: number; accuracy: number }[] = [];
    const targetCount = permissionState === 'granted' ? 6 : 1;

    const sampleOnce = (timeoutMs: number) =>
      new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          maximumAge: 0,
          timeout: timeoutMs
        });
      });

    if (targetCount === 1) {
      // Single non-blocking probe when prompt state is undecided
      try {
        const first = await sampleOnce(1800);
        samples.push({
          lat: first.coords.latitude,
          lon: first.coords.longitude,
          accuracy: first.coords.accuracy
        });
        for (let i = 1; i < 6; i++) {
          const p = await sampleOnce(2500);
          samples.push({ lat: p.coords.latitude, lon: p.coords.longitude, accuracy: p.coords.accuracy });
          onProgress(30 + i * 12);
          await new Promise<void>((resolve) => setTimeout(resolve, 120));
        }
      } catch {
        const msg =
          t.geo_permission_prompt_skipped ||
          'ℹ️ Live geolocation fix unavailable or prompt dismissed; marked as restricted rather than poisoned.';
        log(msg);
      }
    } else {
      for (let i = 0; i < 6; i++) {
        try {
          const pos = await sampleOnce(3000);
          samples.push({
            lat: pos.coords.latitude,
            lon: pos.coords.longitude,
            accuracy: pos.coords.accuracy
          });
        } catch {
          break;
        }
        onProgress(30 + Math.floor(((i + 1) / 6) * 60));
        await new Promise<void>((resolve) => setTimeout(resolve, 120));
      }
    }

    if (samples.length < 3) {
      const msg =
        t.geo_insufficient_samples ||
        'ℹ️ Not enough positional samples collected (permission not granted or no fix available); skipping noise-consistency check.';
      log(msg);
      probes.push({
        id: 'geo_permission_drift',
        module: 'geolocation',
        label: t.probe_geo_drift_label || 'Positional Drift & Noise',
        status: 'restricted',
        confidence: 'medium',
        critical: !geoHooked,
        detail: msg,
        metrics: { permissionState, samplesCollected: samples.length }
      });
    } else {
      const jumps: number[] = [];
      for (let i = 1; i < samples.length; i++) {
        jumps.push(haversineMeters(samples[i - 1].lat, samples[i - 1].lon, samples[i].lat, samples[i].lon));
      }
      const avgJump = jumps.reduce((a, b) => a + b, 0) / jumps.length;
      const avgAccuracy = samples.reduce((a, s) => a + s.accuracy, 0) / samples.length;

      log(
        (t.geo_sample_summary || '📊 Collected {n} samples: avg consecutive jump = {jump}m, avg declared accuracy = {acc}m')
          .replace('{n}', String(samples.length))
          .replace('{jump}', avgJump.toFixed(1))
          .replace('{acc}', avgAccuracy.toFixed(1))
      );

      const driftPoisoned = avgJump > Math.max(30, avgAccuracy * 3);
      log(
        driftPoisoned
          ? (t.geo_noise_detected || '❌ Positional noise detected: consecutive reads jump ~{jump}m on average.')
              .replace('{jump}', avgJump.toFixed(1))
              .replace('{acc}', avgAccuracy.toFixed(1))
          : t.geo_positions_stable || '✅ Consecutive positional reads are consistent with the declared accuracy.'
      );

      probes.push({
        id: 'geo_permission_drift',
        module: 'geolocation',
        label: t.probe_geo_drift_label || 'Positional Drift & Noise',
        status: driftPoisoned ? 'poisoned' : 'clean',
        confidence: 'high',
        critical: true,
        detail: driftPoisoned
          ? `Average jump (${avgJump.toFixed(1)}m) exceeds declared accuracy radius (${avgAccuracy.toFixed(1)}m).`
          : t.geo_positions_stable || 'Consecutive positional samples match declared accuracy.',
        metrics: {
          samplesCollected: samples.length,
          avgJumpMeters: Number(avgJump.toFixed(1)),
          avgAccuracyMeters: Number(avgAccuracy.toFixed(1))
        }
      });
    }
  } finally {
    realm.cleanup();
  }

  onProgress(100);
  const verdict = summarizeModuleVerdict(probes);
  log(
    verdict.status === 'poisoned'
      ? t.poisoned_log || '⚠️ Environment is likely poisoned (Noise Injection detected).'
      : verdict.status === 'restricted'
        ? t.restricted_log || 'ℹ️ Geolocation sampling is restricted by browser permissions.'
        : t.geo_stable || '✅ Geolocation APIs and positional behavior appear stable, no poisoning or hooks detected.'
  );

  return {
    module: 'geolocation',
    status: verdict.status,
    confidence: verdict.confidence,
    probes,
    logs,
    durationMs: Math.round(performance.now() - startedAt),
    timestamp: Date.now()
  };
};

const parseShortGmtOffsetMinutes = (tzString: string): number | null => {
  if (/^(GMT|UTC)$/i.test(tzString.trim())) return 0;
  const match = tzString.match(/(?:GMT|UTC)([+-])(\d{1,2})(?::?(\d{2}))?/i);
  if (!match) return null;
  const sign = match[1] === '+' ? -1 : 1; // JS getTimezoneOffset is UTC - Local in minutes
  const hours = parseInt(match[2], 10);
  const mins = match[3] ? parseInt(match[3], 10) : 0;
  return sign * (hours * 60 + mins);
};

/**
 * 7. Environment, Timing Quantization & Cross-Context Consistency Diagnostics (NEW)
 */
export const runEnvironmentTimingDiagnostic = async (
  t: PoisoningTranslations,
  onLog: (msg: string) => void,
  onProgress: (p: number) => void
): Promise<DiagnosticResult> => {
  const startedAt = performance.now();
  const logs: string[] = [];
  const probes: ProbeEvidence[] = [];
  const log = (msg: string) => {
    logs.push(msg);
    onLog(msg);
  };

  log(t.testing_environment || 'Testing timer precision, timezone consistency, and cross-context environment integrity...');
  onProgress(0);

  const realm = createCleanRealm();
  try {
    // 1. High-resolution timer precision & hook inspection
    const cleanPerfProto = (realm.win?.performance ? Object.getPrototypeOf(realm.win.performance) : null) as object | null;
    const perfProto = Object.getPrototypeOf(performance) as object | null;
    const perfHook = inspectNativeMethod(performance, 'now', {
      expectedOnPrototype: true,
      prototypeObj: perfProto,
      cleanRealmProto: cleanPerfProto,
      label: 'Performance.now'
    });
    const dateNowHook = inspectNativeMethod(Date, 'now', {
      cleanRealmProto: (realm.win as unknown as { Date?: typeof Date } | null)?.Date,
      label: 'Date.now'
    });

    const samplesMs: number[] = [];
    const deadline = performance.now() + 28;
    for (let i = 0; i < 400 && performance.now() < deadline; i++) {
      samplesMs.push(performance.now());
    }
    const timerAnalysis = analyzeTimerQuantization(samplesMs);
    const timerHooked = perfHook.hooked || dateNowHook.hooked;
    const timerPoisoned = timerHooked || timerAnalysis.suspicious;

    if (timerHooked) {
      log(t.env_timer_hooked || '❌ Suspicious Proxy/Hook detected on performance.now() or Date.now().');
    } else if (timerAnalysis.suspicious) {
      log(
        t.env_timer_clamped ||
          `❌ High-resolution timer quantization/clamping detected (min positive step=${timerAnalysis.minPositiveStepMs.toFixed(3)}ms, bucket=${timerAnalysis.quantizedToMs ?? 'coarse'}ms).`
      );
    } else {
      log(
        t.env_timer_stable ||
          `✅ performance.now() resolution is un-clamped (min step=${timerAnalysis.minPositiveStepMs.toFixed(4)}ms).`
      );
    }

    probes.push({
      id: 'timer_precision_quantization',
      module: 'environment',
      label: t.probe_env_timer_label || 'Timer Precision & Quantization',
      status: timerPoisoned ? 'poisoned' : timerAnalysis.restricted ? 'restricted' : 'clean',
      confidence: timerHooked ? 'high' : timerAnalysis.suspicious ? 'medium' : 'high',
      critical: true,
      detail: timerHooked
        ? t.env_timer_hooked || 'Timer method hook detected.'
        : timerAnalysis.suspicious
          ? t.env_timer_clamped || 'Timer clamping or coarse jitter detected (typical of RFP/Tor).'
          : t.env_timer_stable || 'High-resolution timer increments smoothly.',
      metrics: {
        samples: timerAnalysis.sampleCount,
        minStepMs: Number(timerAnalysis.minPositiveStepMs.toFixed(4)),
        quantizedBucketMs: timerAnalysis.quantizedToMs ?? 'none'
      }
    });

    onProgress(35);
    await new Promise<void>((resolve) => setTimeout(resolve, 25));

    // 2. Timezone & Intl Parity (Date.getTimezoneOffset vs Intl.DateTimeFormat)
    const cleanDateProto = (realm.win as unknown as { Date?: typeof Date } | null)?.Date?.prototype;
    const tzOffsetInspect = inspectNativeMethod(Date.prototype, 'getTimezoneOffset', {
      cleanRealmProto: cleanDateProto,
      label: 'Date.getTimezoneOffset'
    });
    const resolvedTz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    const dateOffsetMin = new Date().getTimezoneOffset();

    let intlOffsetMin: number | null = null;
    try {
      const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: resolvedTz || undefined,
        timeZoneName: 'shortOffset'
      }).formatToParts(new Date());
      const tzPart = parts.find((p) => p.type === 'timeZoneName')?.value || '';
      intlOffsetMin = parseShortGmtOffsetMinutes(tzPart);
    } catch {
      intlOffsetMin = null;
    }

    const offsetMismatch = intlOffsetMin !== null && Math.abs(intlOffsetMin - dateOffsetMin) > 1;
    const tzPoisoned = tzOffsetInspect.hooked || offsetMismatch;

    if (tzPoisoned) {
      log(
        t.env_timezone_mismatch ||
          `❌ Timezone parity anomaly: Intl="${resolvedTz}" (offset=${intlOffsetMin ?? '?'}m) vs Date.getTimezoneOffset()=${dateOffsetMin}m.`
      );
    } else {
      log(
        t.env_timezone_stable ||
          `✅ Timezone parity verified (${resolvedTz || 'UTC'}, offset=${dateOffsetMin}m).`
      );
    }

    probes.push({
      id: 'timezone_intl_parity',
      module: 'environment',
      label: t.probe_env_timezone_label || 'Timezone & Intl Parity',
      status: tzPoisoned ? 'poisoned' : 'clean',
      confidence: tzPoisoned ? 'high' : 'high',
      critical: true,
      detail: tzPoisoned
        ? t.env_timezone_mismatch || 'Mismatch between Intl timeZone and Date timezone offset.'
        : t.env_timezone_stable || 'Intl timezone and Date offset are consistent.',
      metrics: {
        ianaZone: resolvedTz || 'unknown',
        dateOffsetMin,
        intlOffsetMin: intlOffsetMin ?? 'n/a'
      }
    });

    onProgress(65);

    // 3. UA / Client Hints / Navigator & Screen Consistency
    const cleanNavProto = (realm.win?.navigator ? Object.getPrototypeOf(realm.win.navigator) : null) as object | null;
    const uaInspect = inspectNativeMethod(navigator, 'userAgent', {
      expectedOnPrototype: true,
      prototypeObj: Object.getPrototypeOf(navigator),
      cleanRealmProto: cleanNavProto,
      label: 'navigator.userAgent'
    });
    const platformInspect = inspectNativeMethod(navigator, 'platform', {
      expectedOnPrototype: true,
      prototypeObj: Object.getPrototypeOf(navigator),
      cleanRealmProto: cleanNavProto,
      label: 'navigator.platform'
    });

    let uaPlatformMismatch = false;
    const uaData = (navigator as unknown as { userAgentData?: { platform?: string } }).userAgentData;
    const uadPlatform = (uaData?.platform || '').toLowerCase();
    const navPlatform = (navigator.platform || '').toLowerCase();
    const uaLower = (navigator.userAgent || '').toLowerCase();

    if (uadPlatform) {
      if (uadPlatform.includes('windows') && !navPlatform.includes('win') && !uaLower.includes('windows')) {
        uaPlatformMismatch = true;
      } else if (uadPlatform.includes('mac') && !navPlatform.includes('mac') && !uaLower.includes('mac')) {
        uaPlatformMismatch = true;
      } else if (uadPlatform.includes('linux') && !navPlatform.includes('linux') && !uaLower.includes('linux') && !uaLower.includes('android')) {
        uaPlatformMismatch = true;
      }
    }

    const envDescriptorHooked = uaInspect.hooked || platformInspect.hooked || uaPlatformMismatch;
    if (envDescriptorHooked) {
      log(
        t.env_client_hints_mismatch ||
          '❌ Navigator identity hook or User-Agent / Client-Hints platform mismatch detected.'
      );
    } else {
      log(
        t.env_client_hints_stable ||
          '✅ Navigator descriptors, platform, and Client Hints signals are internally consistent.'
      );
    }

    probes.push({
      id: 'env_ua_screen_consistency',
      module: 'environment',
      label: t.probe_env_ua_screen_label || 'Navigator & Client Hints Coherence',
      status: envDescriptorHooked ? 'poisoned' : 'clean',
      confidence: cleanNavProto ? 'high' : 'medium',
      critical: true,
      detail: envDescriptorHooked
        ? t.env_client_hints_mismatch || 'Platform or User-Agent descriptor inconsistency detected.'
        : t.env_client_hints_stable || 'Navigator identity descriptors match clean realm.',
      metrics: {
        platform: navigator.platform || 'n/a',
        clientHintPlatform: uaData?.platform || 'unsupported',
        dpr: window.devicePixelRatio
      }
    });

    onProgress(85);

    // 4. Cross-Context Dedicated Web Worker Parity (Timezone, Platform, Languages, UA)
    const workerRes = await probeWorkerEnvironment();
    if (!workerRes.supported || workerRes.blocked || !workerRes.data) {
      const msg = t.env_worker_csp_restricted || '⚠️ Web Worker context unavailable or blocked by CSP; cross-context parity restricted.';
      log(msg);
      probes.push({
        id: 'env_worker_parity',
        module: 'environment',
        label: t.probe_env_worker_parity_label || 'Worker Cross-Context Parity',
        status: 'restricted',
        confidence: 'medium',
        critical: false,
        detail: msg
      });
    } else {
      const wd = workerRes.data;
      const mainLangs = Array.isArray(navigator.languages) ? navigator.languages.join(',') : navigator.language;
      const tzDiff = Boolean(wd.timeZone && resolvedTz && wd.timeZone !== resolvedTz);
      const uaDiff = Boolean(wd.userAgent && navigator.userAgent && wd.userAgent !== navigator.userAgent);
      const platDiff = Boolean(wd.platform && navigator.platform && wd.platform !== navigator.platform);
      const langDiff = Boolean(wd.languages && mainLangs && wd.languages !== mainLangs);
      const workerPoisoned = tzDiff || uaDiff || platDiff || langDiff;

      if (workerPoisoned) {
        log(
          t.env_worker_parity_mismatch ||
            `❌ Worker vs Main-Thread environment mismatch (tz:${tzDiff}, ua:${uaDiff}, platform:${platDiff}, lang:${langDiff}).`
        );
      } else {
        log(t.env_worker_parity_stable || '✅ Dedicated Worker matches main-thread timezone, language, platform, and UA.');
      }

      probes.push({
        id: 'env_worker_parity',
        module: 'environment',
        label: t.probe_env_worker_parity_label || 'Worker Cross-Context Parity',
        status: workerPoisoned ? 'poisoned' : 'clean',
        confidence: 'high',
        critical: true,
        detail: workerPoisoned
          ? t.env_worker_parity_mismatch || 'Dedicated Worker environment properties diverge from main window.'
          : t.env_worker_parity_stable || 'Dedicated Worker and main window report identical environment values.',
        metrics: {
          workerTimeZone: wd.timeZone || 'n/a',
          workerPlatform: wd.platform || 'n/a',
          parityMatched: !workerPoisoned
        }
      });
    }
  } finally {
    realm.cleanup();
  }

  onProgress(100);
  const verdict = summarizeModuleVerdict(probes);
  log(
    verdict.status === 'poisoned'
      ? t.poisoned_log || '⚠️ Environment is likely poisoned (Noise Injection detected).'
      : t.env_stable || '✅ Timing resolution, timezone, and cross-context environment signals are coherent.'
  );

  return {
    module: 'environment',
    status: verdict.status,
    confidence: verdict.confidence,
    probes,
    logs,
    durationMs: Math.round(performance.now() - startedAt),
    timestamp: Date.now()
  };
};
