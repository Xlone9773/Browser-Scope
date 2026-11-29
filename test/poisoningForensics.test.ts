// test/poisoningForensics.test.ts

import { describe, it, expect } from 'vitest';
import {
  analyzePixelBuffers,
  analyzeTimerQuantization,
  computeGlobalShieldVerdict,
  hashByteArray,
  hashString,
  inspectNativeMethod,
  isHooked,
  summarizeModuleVerdict
} from '../components/canvas-poisoning/utils';
import {
  buildPoisoningExportReport,
  formatReportAsJson,
  formatReportAsText
} from '../components/canvas-poisoning/reportExport';
import { DiagnosticResult, ProbeEvidence } from '../components/canvas-poisoning/types';

describe('Poisoning Forensics & Verdicts Engine', () => {
  it('computes deterministic 64-bit FNV-1a hex hashes for strings and byte arrays', () => {
    const h1 = hashString('canvas-render-sample-A');
    const h2 = hashString('canvas-render-sample-A');
    const h3 = hashString('canvas-render-sample-B');

    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
    expect(h1).toHaveLength(16);

    const b1 = hashByteArray(new Uint8Array([10, 20, 30, 255]));
    const b2 = hashByteArray(new Uint8Array([10, 20, 30, 255]));
    const b3 = hashByteArray(new Uint8Array([10, 20, 31, 255]));
    expect(b1).toBe(b2);
    expect(b1).not.toBe(b3);
    expect(b1).toHaveLength(16);
  });

  it('detects direct hooks and Function.prototype.toString spoofs', () => {
    expect(isHooked(Math.sin as unknown as (...args: never[]) => unknown)).toBe(false);

    const customWrapper = function toDataURL() {
      return 'spoofed';
    };
    expect(isHooked(customWrapper)).toBe(true);

    // Spoof .toString() on function itself to return [native code]
    Object.defineProperty(customWrapper, 'toString', {
      value: () => 'function toDataURL() { [native code] }'
    });
    expect(isHooked(customWrapper)).toBe(true);
  });

  it('detects own-property shadowing and clean-realm mismatch via inspectNativeMethod', () => {
    const cleanProto = {
      sin: Math.sin
    };
    const fakeInstance = Object.create(cleanProto) as { sin: (...args: never[]) => unknown };
    fakeInstance.sin = () => 'hooked';

    const res = inspectNativeMethod(fakeInstance, 'sin', {
      expectedOnPrototype: true,
      prototypeObj: cleanProto,
      cleanRealmProto: cleanProto,
      label: 'Math.sin'
    });

    expect(res.hooked).toBe(true);
    expect(res.reasons).toContain('own_property_shadowing');

    // Clean check passes
    const cleanInstance = Object.create(cleanProto) as object;
    const cleanRes = inspectNativeMethod(cleanInstance, 'sin', {
      expectedOnPrototype: true,
      prototypeObj: cleanProto,
      cleanRealmProto: cleanProto,
      label: 'Math.sin'
    });
    expect(cleanRes.hooked).toBe(false);
    expect(cleanRes.reasons).toEqual([]);

    // Clean realm vs modified prototype mismatch check
    const modifiedProto = {
      sin: Math.cos
    };
    const crossRealmRes = inspectNativeMethod(Object.create(modifiedProto) as object, 'sin', {
      expectedOnPrototype: true,
      prototypeObj: modifiedProto,
      cleanRealmProto: cleanProto,
      label: 'Math.sin'
    });
    expect(crossRealmRes.hooked).toBe(true);
    expect(crossRealmRes.reasons).toContain('clean_realm_method_mismatch');
  });

  it('classifies identical pixel buffers, LSB-only noise, and structural tampering', () => {
    const base = new Uint8ClampedArray([
      100, 120, 140, 255,
      50, 60, 70, 255,
      200, 210, 220, 255,
      10, 20, 30, 255
    ]);

    const identical = analyzePixelBuffers(base, new Uint8ClampedArray(base));
    expect(identical.pattern).toBe('identical');
    expect(identical.changedPixels).toBe(0);
    expect(identical.maxDelta).toBe(0);

    // Subtle +-1 / +-2 LSB perturbations across pixels
    const lsbPerturbed = new Uint8ClampedArray(base);
    lsbPerturbed[0] += 1;
    lsbPerturbed[5] -= 2;
    lsbPerturbed[10] += 1;
    lsbPerturbed[12] += 1;
    const lsbResult = analyzePixelBuffers(base, lsbPerturbed);
    expect(lsbResult.pattern).toBe('lsb_noise');
    expect(lsbResult.changedPixels).toBe(4);
    expect(lsbResult.maxDelta).toBe(2);
    expect(lsbResult.lsbRatio).toBe(1);

    // Large RGB delta -> structural_diff
    const structural = new Uint8ClampedArray(base);
    structural[1] = 250;
    const structResult = analyzePixelBuffers(base, structural);
    expect(structResult.pattern).toBe('structural_diff');
    expect(structResult.maxDelta).toBeGreaterThan(4);
  });

  it('detects 1ms/10ms timer clamping and zero-delta timer restriction', () => {
    // 10ms clamping (Tor / extreme RFP)
    const clamped10ms = [0, 0, 10, 10, 20, 20, 30, 40, 40, 50];
    const q10 = analyzeTimerQuantization(clamped10ms);
    expect(q10.restricted).toBe(false);
    expect(q10.quantizedToMs).toBe(10);
    expect(q10.suspicious).toBe(true);

    // Sub-millisecond jittered Chrome/Firefox standard ticks
    const fineTicks = [10.1, 10.25, 10.37, 10.52, 10.71, 10.95, 11.12];
    const fineRes = analyzeTimerQuantization(fineTicks);
    expect(fineRes.restricted).toBe(false);
    expect(fineRes.quantizedToMs).toBeNull();
    expect(fineRes.suspicious).toBe(false);

    // Zero positive increments -> restricted
    const frozenTicks = [100, 100, 100, 100];
    const frozenRes = analyzeTimerQuantization(frozenTicks);
    expect(frozenRes.restricted).toBe(true);
  });

  it('aggregates tri-state verdicts cleanly across probe and global levels', () => {
    const cleanProbe: ProbeEvidence = {
      id: 'p1',
      module: 'render_audio',
      label: 'Canvas',
      status: 'clean',
      confidence: 'high',
      detail: 'Stable'
    };
    const nonCriticalRestricted: ProbeEvidence = {
      id: 'p2',
      module: 'render_audio',
      label: 'OffscreenCanvas',
      status: 'restricted',
      confidence: 'low',
      critical: false,
      detail: 'Unavailable'
    };
    const criticalRestricted: ProbeEvidence = {
      id: 'p3',
      module: 'geolocation',
      label: 'Geo Permission',
      status: 'restricted',
      confidence: 'medium',
      critical: true,
      detail: 'Denied'
    };
    const poisonedProbe: ProbeEvidence = {
      id: 'p4',
      module: 'render_audio',
      label: 'Canvas Pixel Noise',
      status: 'poisoned',
      confidence: 'high',
      detail: 'LSB tampering detected'
    };

    expect(summarizeModuleVerdict([cleanProbe, nonCriticalRestricted])).toEqual({
      status: 'clean',
      confidence: 'medium'
    });
    expect(summarizeModuleVerdict([cleanProbe, criticalRestricted])).toEqual({
      status: 'restricted',
      confidence: 'medium'
    });
    expect(summarizeModuleVerdict([cleanProbe, criticalRestricted, poisonedProbe])).toEqual({
      status: 'poisoned',
      confidence: 'high'
    });

    const mkModule = (
      mod: DiagnosticResult['module'],
      status: DiagnosticResult['status'],
      confidence: DiagnosticResult['confidence']
    ): DiagnosticResult => ({
      module: mod,
      status,
      confidence,
      probes: [],
      logs: [],
      durationMs: 12,
      timestamp: 1000
    });

    const globalRestricted = computeGlobalShieldVerdict([
      mkModule('render_audio', 'clean', 'high'),
      mkModule('geolocation', 'restricted', 'medium')
    ]);
    expect(globalRestricted.overallStatus).toBe('restricted');
    expect(globalRestricted.counts).toEqual({ clean: 1, restricted: 1, poisoned: 0 });

    const globalHighShield = computeGlobalShieldVerdict([
      mkModule('render_audio', 'poisoned', 'high'),
      mkModule('fonts', 'poisoned', 'high'),
      mkModule('geometry', 'poisoned', 'medium')
    ]);
    expect(globalHighShield.overallStatus).toBe('poisoned');
    expect(globalHighShield.shieldLevel).toBe('HIGH');
  });

  it('builds structured JSON and readable text forensic export reports', () => {
    const sampleModules: DiagnosticResult[] = [
      {
        module: 'environment',
        status: 'restricted',
        confidence: 'medium',
        durationMs: 18,
        timestamp: 1700000000000,
        logs: ['Timer check ok', 'Worker blocked by CSP'],
        probes: [
          {
            id: 'env_worker',
            module: 'environment',
            label: 'Worker Parity',
            status: 'restricted',
            confidence: 'low',
            detail: 'Blocked by CSP',
            metrics: { blocked: true }
          }
        ]
      }
    ];

    const report = buildPoisoningExportReport(sampleModules, []);
    expect(report.overallStatus).toBe('restricted');
    expect(report.modules).toHaveLength(1);

    const jsonStr = formatReportAsJson(report);
    const parsed = JSON.parse(jsonStr);
    expect(parsed.overallStatus).toBe('restricted');
    expect(parsed.modules[0].module).toBe('environment');

    const textStr = formatReportAsText(report, { title: 'Noise & Poisoning Detection' });
    expect(textStr).toContain('Noise & Poisoning Detection');
    expect(textStr).toContain('[ENVIRONMENT]');
    expect(textStr).toContain('Worker Parity');
    expect(textStr).toContain('blocked=true');
  });
});
