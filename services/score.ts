import {
  ConsistencyStatus,
  FingerprintScore,
  ScoreActionability,
  ScoreAdjustment,
  ScoreCategory,
  ScoreFactor,
  ScoreFactorStatus,
  ScorePriority,
} from '../types';
import {
  expandIpv6Groups,
  parseIpv4ToUint32,
} from '../utils/ipClassification';
import { isBatteryValueReadable } from './detectors/hardware';

export interface ScoreInput {
  canvasHash: string;
  webglHash: string;
  userAgent: string;
  cpu: string | number;
  memory: string | number;
  gpuRenderer: string;
  battery: string;
  screenRes: string;
  pixelRatio: number;
  colorDepth: number;
  audioRate: string;
  webRTC: string;
  drmCount: number;
  touchPoints: number;
  clientHints?: {
    architecture?: string;
    bitness?: string;
    model?: string;
    platformVersion?: string;
    platform?: string;
    fullVersionList?: { brand: string; version: string }[];
  };
  hdr: boolean;
  timezone?: string;
  languages?: string;
  fontsCount?: number;
  doNotTrack?: string | null;
  gamepads?: number;
  orientation?: string;
  networkType?: string;
  // Expanded optional diagnostic signals
  webglExtensionsCount?: number;
  maxTextureSize?: string | number;
  audioLatency?: string;
  audioChannels?: number | string;
  speechVoices?: number;
  codecCount?: number;
  colorGamut?: string;
  screenExtended?: boolean;
  availableSize?: string;
  os?: string;
  platform?: string;
  gpcEnabled?: boolean;
  adBlockEnabled?: boolean;
  isBot?: boolean;
  cookiesEnabled?: boolean;
  pdfViewer?: boolean;
  webgpuCompute?: boolean;
  webnn?: boolean;
  wasmSimd?: boolean;
  calendar?: string;
  numberingSystem?: string;
  networkDownlink?: string;
  networkRtt?: string;
}

export const SCORE_WEIGHTS: Record<ScoreCategory, number> = {
  browser: 0.35,
  hardware: 0.25,
  network: 0.15,
  media: 0.15,
  screen: 0.10,
};

const COMMON_RESOLUTIONS = new Set([
  '1920x1080',
  '1920 x 1080',
  '1366x768',
  '1366 x 768',
  '1440x900',
  '1440 x 900',
  '1536x864',
  '1536 x 864',
  '1280x720',
  '1280 x 720',
  '1280x800',
  '1280 x 800',
  '1600x900',
  '1600 x 900',
  '2560x1440',
  '2560 x 1440',
  '3840x2160',
  '3840 x 2160',
]);

const DEDICATED_GPU_PATTERNS =
  /(nvidia|geforce|rtx|gtx|radeon|rx\s*\d|apple\s*m\d|adreno\s*[678]\d\d|mali-g\d\d)/i;
const GENERIC_GPU_PATTERNS =
  /(software\s*rasterizer|swiftshader|llvmpipe|generic|unknown|microsoft\s*basic)/i;

const INVALID_HASH_VALUES = new Set([
  '',
  'error',
  'not supported',
  'render failed',
  'unavailable',
  'blocked',
  'unknown',
]);

export const isRenderSignatureValid = (hash?: string | null): boolean => {
  if (!hash) return false;
  const normalized = hash.trim().toLowerCase();
  return normalized.length > 0 && !INVALID_HASH_VALUES.has(normalized);
};

/**
 * Normalizes raw device memory values (numeric GB, "8 GB", "512 MB", "16 ГБ", "512 МБ", etc.) into GB.
 */
export const parseMemoryToGb = (memory: string | number | undefined | null): number | null => {
  if (typeof memory === 'number') {
    return Number.isFinite(memory) && memory > 0 ? memory : null;
  }
  if (typeof memory !== 'string') return null;

  const trimmed = memory.trim();
  if (!trimmed || /^unknown$/i.test(trimmed)) return null;

  const match = trimmed.match(/^(\d+(?:[.,]\d+)?)\s*([a-zA-Zа-яА-ЯёЁ]*)/);
  if (!match) return null;

  const numericValue = parseFloat(match[1].replace(',', '.'));
  if (!Number.isFinite(numericValue) || numericValue <= 0) return null;

  const unit = (match[2] || '').toLowerCase();
  if (!unit || unit === 'gb' || unit === 'gib' || unit === 'гб') {
    return numericValue;
  }
  if (unit === 'tb' || unit === 'tib' || unit === 'тб') {
    return numericValue * 1024;
  }
  if (unit === 'mb' || unit === 'mib' || unit === 'мб') {
    return numericValue / 1024;
  }
  if (unit === 'kb' || unit === 'kib' || unit === 'кб') {
    return numericValue / (1024 * 1024);
  }
  if (unit === 'b' || unit === 'bytes' || unit === 'б') {
    return numericValue / (1024 * 1024 * 1024);
  }

  return numericValue;
};

const isIpv4InRange = (ipInt: number, baseOctets: [number, number, number, number], prefixLen: number): boolean => {
  const baseInt =
    (((baseOctets[0] << 24) | (baseOctets[1] << 16) | (baseOctets[2] << 8) | baseOctets[3]) >>> 0);
  const mask = prefixLen === 0 ? 0 : (0xffffffff << (32 - prefixLen)) >>> 0;
  return (ipInt & mask) === (baseInt & mask);
};

export const isPrivateOrLocalIp = (rawIp: string): boolean => {
  const cleaned = rawIp.trim().replace(/^\[|\]$/g, '');
  const ipv4Int = parseIpv4ToUint32(cleaned);
  if (ipv4Int !== null) {
    return (
      isIpv4InRange(ipv4Int, [10, 0, 0, 0], 8) ||
      isIpv4InRange(ipv4Int, [100, 64, 0, 0], 10) ||
      isIpv4InRange(ipv4Int, [127, 0, 0, 0], 8) ||
      isIpv4InRange(ipv4Int, [169, 254, 0, 0], 16) ||
      isIpv4InRange(ipv4Int, [172, 16, 0, 0], 12) ||
      isIpv4InRange(ipv4Int, [192, 168, 0, 0], 16) ||
      isIpv4InRange(ipv4Int, [0, 0, 0, 0], 8)
    );
  }

  const groups = expandIpv6Groups(cleaned);
  if (groups) {
    const allZeroExceptLast = groups.slice(0, 7).every((g) => g === 0);
    if (allZeroExceptLast && (groups[7] === 0 || groups[7] === 1)) {
      return true;
    }
    const isIpv4Mapped =
      groups[0] === 0 &&
      groups[1] === 0 &&
      groups[2] === 0 &&
      groups[3] === 0 &&
      groups[4] === 0 &&
      groups[5] === 0xffff;
    if (isIpv4Mapped) {
      const mappedInt = ((groups[6] << 16) | groups[7]) >>> 0;
      const dotted = [
        (mappedInt >>> 24) & 0xff,
        (mappedInt >>> 16) & 0xff,
        (mappedInt >>> 8) & 0xff,
        mappedInt & 0xff,
      ].join('.');
      return isPrivateOrLocalIp(dotted);
    }
    if ((groups[0] & 0xfe00) === 0xfc00) return true; // fc00::/7 ULA
    if ((groups[0] & 0xffc0) === 0xfe80 || (groups[0] & 0xffc0) === 0xfec0) return true; // fe80::/10 LLA
  }

  return false;
};

export interface WebRtcClassification {
  state: 'protected' | 'private' | 'public';
  leakedIps: string[];
}

export const classifyWebRtcValue = (raw?: string | null): WebRtcClassification => {
  const rtcStr = raw ? raw.trim() : '';
  const rtcLower = rtcStr.toLowerCase();

  if (
    !rtcStr ||
    rtcLower.includes('hidden') ||
    rtcLower.includes('timeout') ||
    rtcLower.includes('not supported') ||
    rtcLower.includes('protected') ||
    rtcLower.includes('unavailable') ||
    rtcLower.includes('n/a') ||
    rtcLower === 'unknown' ||
    rtcLower === 'error'
  ) {
    return { state: 'protected', leakedIps: [] };
  }

  const tokens = rtcStr
    .split(/[\s,;]+/)
    .map((token) => token.trim().replace(/^\[|\]$/g, ''))
    .filter(Boolean);

  if (tokens.length > 0 && tokens.every((token) => token.toLowerCase().endsWith('.local'))) {
    return { state: 'protected', leakedIps: [] };
  }

  const validIps = tokens.filter(
    (token) => parseIpv4ToUint32(token) !== null || expandIpv6Groups(token) !== null
  );

  if (validIps.length > 0) {
    const hasPublicIp = validIps.some((ip) => !isPrivateOrLocalIp(ip));
    return {
      state: hasPublicIp ? 'public' : 'private',
      leakedIps: validIps,
    };
  }

  // Fallback for arbitrary non-standard strings when WebRTC isn't marked safe
  return {
    state: isPrivateOrLocalIp(rtcStr) ? 'private' : 'public',
    leakedIps: [rtcStr],
  };
};

const computeFactorPriority = (
  status: ScoreFactorStatus,
  weightedScore: number,
  actionability: ScoreActionability,
  id: string
): ScorePriority => {
  if (status === 'protected' || weightedScore <= 0) {
    return 'safe';
  }
  if (status === 'anomaly') {
    return 'P0';
  }
  if (id === 'webrtc_leak' && weightedScore >= 6) {
    return 'P0';
  }
  if ((actionability === 'configurable' || actionability === 'browser_setting') && weightedScore >= 5) {
    return 'P0';
  }
  if (weightedScore >= 5) {
    return 'P1';
  }
  if (weightedScore >= 2.5) {
    return 'P2';
  }
  return 'P3';
};

const parseResolutionDimensions = (raw?: string): { width: number; height: number } | null => {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === 'Unknown' || trimmed === '0x0' || trimmed === '0 x 0') {
    return null;
  }
  const parts = trimmed.split(/[xX*]/).map((p) => parseInt(p.trim(), 10));
  if (parts.length < 2 || Number.isNaN(parts[0]) || Number.isNaN(parts[1])) {
    return null;
  }
  if (parts[0] <= 0 || parts[1] <= 0) return null;
  return { width: parts[0], height: parts[1] };
};

export const calculateFingerprintScore = (input: ScoreInput): FingerprintScore => {
  const factors: ScoreFactor[] = [];
  const adjustments: ScoreAdjustment[] = [];
  const weights: Record<ScoreCategory, number> = { ...SCORE_WEIGHTS };

  const addFactor = (
    id: string,
    value: string | number,
    score: number,
    maxScore: number,
    category: ScoreCategory,
    description: string,
    options: {
      status?: ScoreFactorStatus;
      actionability?: ScoreActionability;
      valueKey?: string;
      valueParams?: Record<string, string | number>;
      remediationKey?: string;
    } = {}
  ) => {
    const weight = weights[category];
    const weightedScore = parseFloat((score * weight).toFixed(2));
    const weightedMaxScore = parseFloat((maxScore * weight).toFixed(2));
    const actionability = options.actionability ?? 'browser_setting';
    const status: ScoreFactorStatus =
      options.status ?? (score > 0 ? 'exposed' : 'generic');
    const priority = computeFactorPriority(status, weightedScore, actionability, id);

    factors.push({
      id,
      value,
      score,
      maxScore,
      weightedScore,
      weightedMaxScore,
      description,
      category,
      status,
      priority,
      actionability,
      valueKey: options.valueKey,
      valueParams: options.valueParams,
      remediationKey: options.remediationKey,
      categoryWeight: weight,
    });
  };

  let catHardware = 0;
  let catBrowser = 0;
  let catScreen = 0;
  let catMedia = 0;
  let catNetwork = 0;

  // =========================================================================
  // 1. BROWSER CATEGORY (Weight 35%, Normalized 0-100)
  // =========================================================================

  // Canvas Hash (Max 25)
  const hasValidCanvas = isRenderSignatureValid(input.canvasHash);
  if (hasValidCanvas) {
    catBrowser += 25;
    addFactor('canvas_hash', 'val_unique', 25, 25, 'browser', 'desc_canvas_unique', {
      status: 'exposed',
      actionability: 'configurable',
      valueKey: 'val_unique',
      remediationKey: 'rem_canvas',
    });
  } else {
    addFactor('canvas_hash', 'val_protected', 0, 25, 'browser', 'desc_canvas_generic', {
      status: 'protected',
      actionability: 'configurable',
      valueKey: 'val_protected',
    });
  }

  // WebGL Hash (Max 25)
  const hasValidWebgl = isRenderSignatureValid(input.webglHash);
  if (hasValidWebgl) {
    catBrowser += 25;
    addFactor('webgl_hash', 'val_unique', 25, 25, 'browser', 'desc_webgl_unique', {
      status: 'exposed',
      actionability: 'configurable',
      valueKey: 'val_unique',
      remediationKey: 'rem_webgl',
    });
  } else {
    addFactor('webgl_hash', 'val_protected', 0, 25, 'browser', 'desc_webgl_generic', {
      status: 'protected',
      actionability: 'configurable',
      valueKey: 'val_protected',
    });
  }

  // Installed Fonts (Max 20)
  const fontCount = typeof input.fontsCount === 'number' && input.fontsCount > 0 ? Math.round(input.fontsCount) : 0;
  if (fontCount > 0) {
    let fontScore = 4;
    let fontDesc = 'desc_fonts_common';
    if (fontCount >= 120) {
      fontScore = 20;
      fontDesc = 'desc_fonts_unique';
    } else if (fontCount >= 60) {
      fontScore = 15;
      fontDesc = 'desc_fonts_unique';
    } else if (fontCount >= 25) {
      fontScore = 12;
      fontDesc = 'desc_fonts_unique';
    } else if (fontCount >= 12) {
      fontScore = 8;
      fontDesc = 'desc_fonts_common';
    }
    catBrowser += fontScore;
    addFactor('installed_fonts', `${fontCount} Fonts`, fontScore, 20, 'browser', fontDesc, {
      status: fontScore >= 12 ? 'exposed' : 'generic',
      actionability: 'browser_setting',
      valueKey: 'val_fonts_count',
      valueParams: { count: fontCount },
      remediationKey: 'rem_fonts',
    });
  } else {
    addFactor('installed_fonts', 'Unknown', 0, 20, 'browser', 'desc_fonts_unknown', {
      status: 'generic',
      actionability: 'browser_setting',
      valueKey: 'val_unknown',
      remediationKey: 'rem_fonts',
    });
  }

  // Timezone (Max 8)
  if (input.timezone && input.timezone !== 'Unknown' && input.timezone.trim().length > 0) {
    catBrowser += 8;
    addFactor('system_timezone', input.timezone, 8, 8, 'browser', 'desc_locale_unique', {
      status: 'exposed',
      actionability: 'browser_setting',
      remediationKey: 'rem_locale',
    });
  } else {
    addFactor('system_timezone', 'Unknown', 0, 8, 'browser', 'desc_generic', {
      status: 'generic',
      actionability: 'browser_setting',
      valueKey: 'val_unknown',
    });
  }

  // Language Preferences & Intl Signature (Max 7)
  const langList = (input.languages || '')
    .split(',')
    .map((l) => l.trim())
    .filter(Boolean);
  const hasCustomIntl =
    (input.calendar && input.calendar !== 'gregory') ||
    (input.numberingSystem && input.numberingSystem !== 'latn');

  if (langList.length > 1 || (langList.length === 1 && hasCustomIntl)) {
    catBrowser += 7;
    addFactor('language_preferences', 'val_specific', 7, 7, 'browser', 'desc_locale_unique', {
      status: 'exposed',
      actionability: 'browser_setting',
      valueKey: 'val_lang_multi',
      valueParams: { count: langList.length, primary: langList[0] || '' },
      remediationKey: 'rem_locale',
    });
  } else if (input.languages && input.languages !== 'Unknown' && langList.length === 1) {
    catBrowser += 3;
    addFactor('language_preferences', langList[0], 3, 7, 'browser', 'desc_generic', {
      status: 'generic',
      actionability: 'browser_setting',
      remediationKey: 'rem_locale',
    });
  } else {
    addFactor('language_preferences', 'Unknown', 0, 7, 'browser', 'desc_generic', {
      status: 'generic',
      actionability: 'browser_setting',
      valueKey: 'val_unknown',
    });
  }

  // User Agent & Client Hints (Max 12)
  if (input.userAgent && input.userAgent.length > 30) {
    let uaScore = 6;
    let uaDesc = 'desc_ua_unique';
    const hasHighEntropyCh = Boolean(
      input.clientHints &&
        (input.clientHints.model || input.clientHints.architecture || input.clientHints.bitness)
    );
    if (hasHighEntropyCh) {
      uaScore = 12;
      uaDesc = 'desc_ua_ch';
    } else if (input.userAgent.length > 80) {
      uaScore = 8;
    }
    catBrowser += uaScore;
    addFactor('user_agent', 'val_specific', uaScore, 12, 'browser', uaDesc, {
      status: 'exposed',
      actionability: 'browser_setting',
      valueKey: hasHighEntropyCh ? 'val_ua_ch' : 'val_specific',
      valueParams: hasHighEntropyCh
        ? {
            arch: input.clientHints?.architecture || '-',
            bitness: input.clientHints?.bitness || '-',
          }
        : undefined,
      remediationKey: 'rem_ua_ch',
    });
  } else {
    addFactor('user_agent', 'val_generic', 0, 12, 'browser', 'desc_generic', {
      status: 'generic',
      actionability: 'browser_setting',
      valueKey: 'val_generic',
    });
  }

  // Do Not Track (Max 3)
  const dntEnabled =
    input.doNotTrack === '1' || input.doNotTrack === 'true' || input.doNotTrack === 'yes';
  if (dntEnabled) {
    catBrowser += 3;
    addFactor('dnt_enabled', 'val_specific', 3, 3, 'browser', 'desc_dnt_unique', {
      status: 'exposed',
      actionability: 'browser_setting',
      valueKey: 'val_specific',
      remediationKey: 'rem_privacy_flags',
    });
  } else {
    addFactor('dnt_enabled', 'val_generic', 0, 3, 'browser', 'desc_dnt_generic', {
      status: 'generic',
      actionability: 'browser_setting',
      valueKey: 'val_generic',
    });
  }

  // Privacy & Automation Posture (GPC / AdBlock / WebDriver) when signals are present
  if (
    input.gpcEnabled !== undefined ||
    input.adBlockEnabled !== undefined ||
    input.isBot !== undefined
  ) {
    if (input.isBot) {
      catBrowser += 6;
      addFactor('privacy_posture', 'val_privacy_bot', 6, 6, 'browser', 'desc_privacy_bot', {
        status: 'anomaly',
        actionability: 'anomaly',
        valueKey: 'val_privacy_bot',
        remediationKey: 'rem_consistency',
      });
    } else if (input.gpcEnabled || input.adBlockEnabled) {
      const activeGuards = [
        input.gpcEnabled ? 'GPC' : null,
        input.adBlockEnabled ? 'AdBlock' : null,
      ]
        .filter(Boolean)
        .join(' + ');
      addFactor('privacy_posture', activeGuards, 0, 6, 'browser', 'desc_privacy_protected', {
        status: 'protected',
        actionability: 'configurable',
        valueKey: 'val_privacy_protected',
        valueParams: { guards: activeGuards },
      });
    } else {
      addFactor('privacy_posture', 'val_privacy_standard', 0, 6, 'browser', 'desc_privacy_standard', {
        status: 'generic',
        actionability: 'configurable',
        valueKey: 'val_privacy_standard',
        remediationKey: 'rem_privacy_flags',
      });
    }
  }

  // =========================================================================
  // 2. HARDWARE CATEGORY (Weight 25%, Normalized 0-100)
  // =========================================================================

  // GPU Renderer (Max 35)
  if (input.gpuRenderer && input.gpuRenderer !== 'Unknown' && input.gpuRenderer.length > 5) {
    const rawCpuCheck = parseInt(String(input.cpu), 10);
    if (GENERIC_GPU_PATTERNS.test(input.gpuRenderer)) {
      catHardware += 5;
      const suspiciousSoftwareGpu = !Number.isNaN(rawCpuCheck) && rawCpuCheck >= 8;
      addFactor('gpu_renderer', input.gpuRenderer, 5, 35, 'hardware', 'desc_hardware_generic', {
        status: suspiciousSoftwareGpu ? 'anomaly' : 'generic',
        actionability: suspiciousSoftwareGpu ? 'anomaly' : 'hardware_fixed',
        remediationKey: suspiciousSoftwareGpu ? 'rem_consistency' : 'rem_hardware_fixed',
      });
    } else if (DEDICATED_GPU_PATTERNS.test(input.gpuRenderer) || input.gpuRenderer.length > 25) {
      catHardware += 35;
      addFactor('gpu_renderer', input.gpuRenderer, 35, 35, 'hardware', 'desc_gpu_unique', {
        status: 'exposed',
        actionability: 'hardware_fixed',
        remediationKey: 'rem_hardware_fixed',
      });
    } else {
      catHardware += 20;
      addFactor('gpu_renderer', input.gpuRenderer, 20, 35, 'hardware', 'desc_hardware_generic', {
        status: 'exposed',
        actionability: 'hardware_fixed',
        remediationKey: 'rem_hardware_fixed',
      });
    }
  } else {
    addFactor('gpu_renderer', 'Unknown', 0, 35, 'hardware', 'desc_generic', {
      status: 'protected',
      actionability: 'browser_setting',
      valueKey: 'val_unknown',
    });
  }

  // Concurrency & Unit-Aware Memory (Max 30)
  const rawCpu = parseInt(String(input.cpu), 10);
  const parsedMemGb = parseMemoryToGb(input.memory);
  const validCpu = !Number.isNaN(rawCpu) && rawCpu > 0;
  const validMem = parsedMemGb !== null && parsedMemGb > 0;

  if (validCpu && validMem) {
    let hwScore = 14;
    let hwDesc = 'desc_hardware_generic';
    if (rawCpu >= 16 || parsedMemGb >= 32) {
      hwScore = 30;
      hwDesc = 'desc_hardware_unique';
    } else if ((rawCpu % 2 !== 0 && rawCpu > 1) || rawCpu > 8 || parsedMemGb > 16) {
      hwScore = 24;
      hwDesc = 'desc_hardware_unique';
    }
    catHardware += hwScore;
    const formattedMem = Number.isInteger(parsedMemGb)
      ? parsedMemGb
      : Number(parsedMemGb.toFixed(2));
    addFactor(
      'hardware_concurrency',
      `${rawCpu} Cores, ${formattedMem}GB RAM`,
      hwScore,
      30,
      'hardware',
      hwDesc,
      {
        status: hwScore >= 24 ? 'exposed' : 'generic',
        actionability: 'hardware_fixed',
        valueKey: 'val_cores_mem',
        valueParams: { cores: rawCpu, memoryGb: formattedMem },
        remediationKey: 'rem_hardware_fixed',
      }
    );
  } else if (validCpu) {
    catHardware += 8;
    addFactor('hardware_concurrency', `${rawCpu} Cores`, 8, 30, 'hardware', 'desc_hardware_generic', {
      status: 'generic',
      actionability: 'hardware_fixed',
      valueKey: 'val_cores_only',
      valueParams: { cores: rawCpu },
      remediationKey: 'rem_hardware_fixed',
    });
  } else {
    addFactor('hardware_concurrency', 'Unknown', 0, 30, 'hardware', 'desc_generic', {
      status: 'generic',
      actionability: 'hardware_fixed',
      valueKey: 'val_unknown',
    });
  }

  // Touch Support (Max 15)
  if (input.touchPoints > 0) {
    const touchScore = Math.min(15, 8 + Math.min(input.touchPoints, 7));
    catHardware += touchScore;
    addFactor('touch_support', `${input.touchPoints} Points`, touchScore, 15, 'hardware', 'desc_hardware_unique', {
      status: 'exposed',
      actionability: 'hardware_fixed',
      valueKey: 'val_touch_points',
      valueParams: { count: input.touchPoints },
      remediationKey: 'rem_hardware_fixed',
    });
  } else {
    addFactor('touch_support', '0 Points', 0, 15, 'hardware', 'desc_generic', {
      status: 'generic',
      actionability: 'hardware_fixed',
      valueKey: 'val_touch_points',
      valueParams: { count: 0 },
    });
  }

  // Battery Status (Max 10)
  const batteryReadable = isBatteryValueReadable(input.battery);
  if (batteryReadable) {
    catHardware += 10;
    addFactor('battery_status', 'val_readable', 10, 10, 'hardware', 'desc_battery_unique', {
      status: 'exposed',
      actionability: 'browser_setting',
      valueKey: 'val_readable',
      remediationKey: 'rem_battery',
    });
  } else {
    addFactor('battery_status', 'val_generic', 0, 10, 'hardware', 'desc_battery_generic', {
      status: 'protected',
      actionability: 'browser_setting',
      valueKey: 'val_protected',
    });
  }

  // Gamepads (Max 10)
  const gamepadCount = typeof input.gamepads === 'number' && input.gamepads > 0 ? input.gamepads : 0;
  if (gamepadCount > 0) {
    catHardware += 10;
    addFactor(
      'gamepads_connected',
      `${gamepadCount} Connected`,
      10,
      10,
      'hardware',
      'desc_hardware_unique',
      {
        status: 'exposed',
        actionability: 'configurable',
        valueKey: 'val_gamepads_count',
        valueParams: { count: gamepadCount },
        remediationKey: 'rem_hardware_fixed',
      }
    );
  } else {
    addFactor('gamepads_connected', '0 Connected', 0, 10, 'hardware', 'desc_generic', {
      status: 'generic',
      actionability: 'configurable',
      valueKey: 'val_gamepads_count',
      valueParams: { count: 0 },
    });
  }

  // Compute & WebGL Extensions Surface (when provided by detector)
  if (
    input.webgpuCompute !== undefined ||
    input.webnn !== undefined ||
    input.webglExtensionsCount !== undefined
  ) {
    let computeScore = 0;
    if (input.webgpuCompute) computeScore += 4;
    if (input.webnn) computeScore += 4;
    if (typeof input.webglExtensionsCount === 'number' && input.webglExtensionsCount >= 35) {
      computeScore += 2;
    }
    computeScore = Math.min(10, computeScore);
    catHardware += computeScore;
    const enabledCount =
      (input.webgpuCompute ? 1 : 0) + (input.webnn ? 1 : 0) + (input.wasmSimd ? 1 : 0);
    addFactor('compute_capabilities', `${enabledCount} APIs`, computeScore, 10, 'hardware', computeScore >= 6 ? 'desc_compute_unique' : 'desc_generic', {
      status: computeScore >= 6 ? 'exposed' : 'generic',
      actionability: 'browser_setting',
      valueKey: 'val_compute_flags',
      valueParams: {
        count: enabledCount,
        extCount: input.webglExtensionsCount ?? 0,
      },
      remediationKey: 'rem_webgl',
    });
  }

  // =========================================================================
  // 3. SCREEN CATEGORY (Weight 10%, Normalized 0-100)
  // =========================================================================

  const parsedScreen = parseResolutionDimensions(input.screenRes);
  if (parsedScreen) {
    const { width, height } = parsedScreen;
    const rawRes = input.screenRes.trim();
    let resScore: number;
    let resDesc: string;

    if (COMMON_RESOLUTIONS.has(rawRes) || (width === 1920 && height === 1080)) {
      resScore = 18;
      resDesc = 'desc_generic';
    } else if (width >= 3840 || width / height > 2.2 || width / height < 1.2) {
      resScore = 38;
      resDesc = 'desc_res_unique';
    } else if (width % 10 !== 0 || height % 10 !== 0) {
      resScore = 45;
      resDesc = 'desc_res_unique';
    } else {
      resScore = 25;
      resDesc = 'desc_res_unique';
    }
    catScreen += resScore;
    addFactor('resolution', input.screenRes, resScore, 45, 'screen', resDesc, {
      status: resScore >= 25 ? 'exposed' : 'generic',
      actionability: 'configurable',
      remediationKey: 'rem_screen',
    });
  } else {
    addFactor('resolution', 'Unknown', 0, 45, 'screen', 'desc_generic', {
      status: 'generic',
      actionability: 'configurable',
      valueKey: 'val_unknown',
    });
  }

  // Pixel Ratio, Color Depth, HDR, Gamut & Multi-Monitor (Max 35)
  const dpr = input.pixelRatio || 1;
  const depth = input.colorDepth || 24;
  let advScore = 10;
  if (dpr > 1) {
    advScore += dpr % 1 === 0 ? 12 : 20;
  }
  if (depth > 24) advScore += 5;
  if (input.hdr) advScore += 5;
  if (input.colorGamut && /p3|rec\.?2020/i.test(input.colorGamut)) advScore += 4;
  if (input.screenExtended) advScore += 4;

  advScore = Math.min(35, Math.max(advScore, depth > 0 ? 5 : 0));
  catScreen += advScore;
  addFactor(
    'screen_advanced',
    `DPR ${dpr}${input.hdr ? ', HDR' : ''}`,
    advScore,
    35,
    'screen',
    advScore > 15 ? 'desc_screen_advanced' : 'desc_generic',
    {
      status: advScore > 15 ? 'exposed' : 'generic',
      actionability: 'hardware_fixed',
      valueKey: input.hdr ? 'val_screen_adv_hdr' : 'val_screen_adv',
      valueParams: {
        dpr: Number(dpr.toFixed(2)),
        depth,
        gamut: input.colorGamut || 'sRGB',
      },
      remediationKey: 'rem_screen',
    }
  );

  // Screen Orientation (Max 20)
  const orientation = input.orientation ? input.orientation.toLowerCase() : '';
  if (orientation.includes('secondary') || orientation.includes('portrait')) {
    catScreen += 18;
    addFactor(
      'screen_orientation',
      input.orientation || 'val_specific',
      18,
      20,
      'screen',
      'desc_orientation_unique',
      {
        status: 'exposed',
        actionability: 'configurable',
        valueKey: 'val_orientation_portrait',
        remediationKey: 'rem_screen',
      }
    );
  } else if (orientation.length > 0) {
    catScreen += 6;
    addFactor('screen_orientation', input.orientation || 'Landscape', 6, 20, 'screen', 'desc_generic', {
      status: 'generic',
      actionability: 'configurable',
      valueKey: 'val_orientation_landscape',
    });
  } else {
    catScreen += 6;
    addFactor('screen_orientation', 'val_generic', 6, 20, 'screen', 'desc_generic', {
      status: 'generic',
      actionability: 'configurable',
      valueKey: 'val_generic',
    });
  }

  // =========================================================================
  // 4. MEDIA CATEGORY (Weight 15%, Normalized 0-100)
  // =========================================================================

  // Audio Context (Max 50)
  const audioRateStr = input.audioRate ? input.audioRate.trim() : '';
  const numericRate = parseInt(audioRateStr.replace(/[^\d]/g, ''), 10);
  if (
    audioRateStr &&
    audioRateStr !== 'Unknown' &&
    audioRateStr !== 'Not Supported' &&
    audioRateStr !== 'Error' &&
    !Number.isNaN(numericRate) &&
    numericRate > 0
  ) {
    let audioScore: number;
    let audioDesc: string;
    if (numericRate >= 96000) {
      audioScore = 50;
      audioDesc = 'desc_audio_unique';
    } else if (numericRate !== 44100 && numericRate !== 48000) {
      audioScore = 38;
      audioDesc = 'desc_audio_unique';
    } else {
      audioScore = 20;
      audioDesc = 'desc_generic';
    }
    catMedia += audioScore;
    addFactor('audio_context', input.audioRate, audioScore, 50, 'media', audioDesc, {
      status: audioScore > 20 ? 'exposed' : 'generic',
      actionability: 'configurable',
      valueKey: 'val_audio_rate',
      valueParams: { rate: numericRate },
      remediationKey: 'rem_audio',
    });
  } else {
    addFactor('audio_context', 'Unknown', 0, 50, 'media', 'desc_audio_protected', {
      status: 'protected',
      actionability: 'configurable',
      valueKey: audioRateStr === 'Not Supported' || audioRateStr === 'Error' ? 'val_protected' : 'val_unknown',
    });
  }

  // DRM Support (Max 50)
  const drmCount = typeof input.drmCount === 'number' && input.drmCount > 0 ? input.drmCount : 0;
  if (drmCount > 0) {
    let drmScore = 15;
    if (drmCount >= 4) {
      drmScore = 50;
    } else if (drmCount >= 2) {
      drmScore = 35;
    }
    catMedia += drmScore;
    addFactor(
      'drm_support',
      `${drmCount} ${drmCount === 1 ? 'System' : 'Systems'}`,
      drmScore,
      50,
      'media',
      drmScore > 15 ? 'desc_drm_unique' : 'desc_generic',
      {
        status: drmScore > 15 ? 'exposed' : 'generic',
        actionability: 'browser_setting',
        valueKey: 'val_drm_count',
        valueParams: { count: drmCount },
        remediationKey: 'rem_drm',
      }
    );
  } else {
    addFactor('drm_support', '0 Systems', 0, 50, 'media', 'desc_generic', {
      status: 'protected',
      actionability: 'browser_setting',
      valueKey: 'val_drm_count',
      valueParams: { count: 0 },
    });
  }

  // Speech Synthesis Voices (when supplied)
  if (typeof input.speechVoices === 'number') {
    let voiceScore = 0;
    if (input.speechVoices > 40) voiceScore = 15;
    else if (input.speechVoices > 10) voiceScore = 10;
    else if (input.speechVoices > 0) voiceScore = 5;
    catMedia += voiceScore;
    addFactor(
      'speech_voices',
      `${input.speechVoices} Voices`,
      voiceScore,
      15,
      'media',
      voiceScore >= 10 ? 'desc_speech_unique' : 'desc_generic',
      {
        status: voiceScore >= 10 ? 'exposed' : input.speechVoices === 0 ? 'protected' : 'generic',
        actionability: 'browser_setting',
        valueKey: 'val_voices_count',
        valueParams: { count: input.speechVoices },
        remediationKey: 'rem_audio',
      }
    );
  }

  // Supported Codecs Matrix (when supplied)
  if (typeof input.codecCount === 'number') {
    const codecScore = input.codecCount >= 12 ? 8 : input.codecCount >= 8 ? 4 : 0;
    catMedia += codecScore;
    addFactor(
      'media_codecs',
      `${input.codecCount} Codecs`,
      codecScore,
      8,
      'media',
      codecScore >= 8 ? 'desc_codecs_unique' : 'desc_generic',
      {
        status: codecScore >= 8 ? 'exposed' : 'generic',
        actionability: 'browser_setting',
        valueKey: 'val_codecs_count',
        valueParams: { count: input.codecCount },
        remediationKey: 'rem_drm',
      }
    );
  }

  // =========================================================================
  // 5. NETWORK CATEGORY (Weight 15%, Normalized 0-100)
  // =========================================================================

  const rtcClassification = classifyWebRtcValue(input.webRTC);
  if (rtcClassification.state === 'protected') {
    addFactor('webrtc_leak', 'val_protected', 0, 75, 'network', 'desc_webrtc_safe', {
      status: 'protected',
      actionability: 'configurable',
      valueKey: 'val_protected',
    });
  } else {
    const rtcScore = rtcClassification.state === 'private' ? 45 : 75;
    catNetwork += rtcScore;
    addFactor('webrtc_leak', input.webRTC, rtcScore, 75, 'network', 'desc_webrtc_leak', {
      status: 'exposed',
      actionability: 'configurable',
      remediationKey: 'rem_webrtc',
    });
  }

  const netType = input.networkType ? input.networkType.toLowerCase() : '';
  if (netType && netType !== 'unknown') {
    let netScore = 10;
    let netDesc = 'desc_generic';
    if (netType.includes('5g') || netType.includes('ethernet') || netType.includes('bluetooth')) {
      netScore = 22;
      netDesc = 'desc_network_unique';
    }
    catNetwork += netScore;
    addFactor('network_type', input.networkType || 'val_specific', netScore, 25, 'network', netDesc, {
      status: netScore >= 20 ? 'exposed' : 'generic',
      actionability: 'browser_setting',
      remediationKey: 'rem_webrtc',
    });
  } else {
    addFactor('network_type', 'val_generic', 0, 25, 'network', 'desc_generic', {
      status: 'generic',
      actionability: 'browser_setting',
      valueKey: 'val_generic',
    });
  }

  // =========================================================================
  // 6. CATEGORY NORMALIZATION, PRIVACY CREDITS & CONSISTENCY AUDITS
  // =========================================================================

  const normalize = (val: number) => Math.min(Math.round(val), 100);
  const categoryScores = {
    hardware: normalize(catHardware),
    browser: normalize(catBrowser),
    screen: normalize(catScreen),
    media: normalize(catMedia),
    network: normalize(catNetwork),
  };

  const calculatedBase =
    categoryScores.hardware * weights.hardware +
    categoryScores.browser * weights.browser +
    categoryScores.network * weights.network +
    categoryScores.media * weights.media +
    categoryScores.screen * weights.screen;

  const baseScore = Math.min(100, Math.max(0, Math.round(calculatedBase)));

  // Privacy Protection Credits (reward verifiable anti-tracking postures)
  let rawProtectionCredit = 0;

  if (rtcClassification.state === 'protected') {
    rawProtectionCredit += 3;
    adjustments.push({
      id: 'prot_webrtc_masked',
      kind: 'protection',
      delta: -3,
      severity: 'medium',
      labelKey: 'adj_prot_webrtc_label',
      detailKey: 'adj_prot_webrtc_detail',
    });
  }
  if (!hasValidCanvas || !hasValidWebgl) {
    rawProtectionCredit += 3;
    adjustments.push({
      id: 'prot_graphics_blocked',
      kind: 'protection',
      delta: -3,
      severity: 'medium',
      labelKey: 'adj_prot_graphics_label',
      detailKey: 'adj_prot_graphics_detail',
    });
  }
  if (input.gpcEnabled) {
    rawProtectionCredit += 3;
    adjustments.push({
      id: 'prot_gpc_enabled',
      kind: 'protection',
      delta: -3,
      severity: 'low',
      labelKey: 'adj_prot_gpc_label',
      detailKey: 'adj_prot_gpc_detail',
    });
  }
  if (input.adBlockEnabled) {
    rawProtectionCredit += 2;
    adjustments.push({
      id: 'prot_adblock_active',
      kind: 'protection',
      delta: -2,
      severity: 'low',
      labelKey: 'adj_prot_adblock_label',
      detailKey: 'adj_prot_adblock_detail',
    });
  }
  if (!batteryReadable && input.battery && input.battery !== 'Unknown' && input.battery !== 'N/A') {
    rawProtectionCredit += 1;
    adjustments.push({
      id: 'prot_battery_restricted',
      kind: 'protection',
      delta: -1,
      severity: 'low',
      labelKey: 'adj_prot_battery_label',
      detailKey: 'adj_prot_battery_detail',
    });
  }

  const protectionCredit = Math.min(12, rawProtectionCredit);

  // Cross-Signal Consistency Audits (flag contradictions & automation anomalies)
  let rawConsistencyPenalty = 0;
  const uaLower = (input.userAgent || '').toLowerCase();
  const osLower = (input.os || '').toLowerCase();
  const platformLower = (input.platform || '').toLowerCase();

  if (osLower && uaLower && osLower !== 'unknown os') {
    const mismatch =
      (osLower === 'windows' && !uaLower.includes('windows') && !uaLower.includes('win')) ||
      (osLower === 'macos' && !uaLower.includes('macintosh') && !uaLower.includes('mac os')) ||
      (osLower === 'android' && !uaLower.includes('android')) ||
      (osLower === 'ios' && !/(iphone|ipad|ipod)/i.test(uaLower));
    if (mismatch) {
      rawConsistencyPenalty += 4;
      adjustments.push({
        id: 'audit_ua_os_mismatch',
        kind: 'consistency',
        delta: 4,
        severity: 'high',
        labelKey: 'adj_audit_ua_os_label',
        detailKey: 'adj_audit_ua_os_detail',
        params: { os: input.os || '-' },
      });
    }
  }

  if (platformLower && uaLower) {
    const platMismatch =
      (platformLower.includes('win') && !uaLower.includes('windows') && !uaLower.includes('win')) ||
      (platformLower.includes('mac') && !uaLower.includes('mac') && !uaLower.includes('darwin')) ||
      (platformLower.includes('linux') && !uaLower.includes('linux') && !uaLower.includes('android') && !uaLower.includes('x11'));
    if (platMismatch && !adjustments.some((a) => a.id === 'audit_ua_os_mismatch')) {
      rawConsistencyPenalty += 4;
      adjustments.push({
        id: 'audit_platform_mismatch',
        kind: 'consistency',
        delta: 4,
        severity: 'high',
        labelKey: 'adj_audit_platform_label',
        detailKey: 'adj_audit_platform_detail',
        params: { platform: input.platform || '-' },
      });
    }
  }

  if (input.gpuRenderer && GENERIC_GPU_PATTERNS.test(input.gpuRenderer) && validCpu && rawCpu >= 8) {
    rawConsistencyPenalty += 3;
    adjustments.push({
      id: 'audit_software_gpu_multicore',
      kind: 'consistency',
      delta: 3,
      severity: 'medium',
      labelKey: 'adj_audit_soft_gpu_label',
      detailKey: 'adj_audit_soft_gpu_detail',
      params: { cores: rawCpu },
    });
  }

  if (input.isBot) {
    rawConsistencyPenalty += 5;
    adjustments.push({
      id: 'audit_webdriver_detected',
      kind: 'consistency',
      delta: 5,
      severity: 'high',
      labelKey: 'adj_audit_bot_label',
      detailKey: 'adj_audit_bot_detail',
    });
  }

  const parsedAvail = parseResolutionDimensions(input.availableSize);
  if (
    parsedScreen &&
    parsedAvail &&
    (parsedAvail.width > parsedScreen.width || parsedAvail.height > parsedScreen.height)
  ) {
    rawConsistencyPenalty += 3;
    adjustments.push({
      id: 'audit_screen_geometry_impossible',
      kind: 'consistency',
      delta: 3,
      severity: 'medium',
      labelKey: 'adj_audit_screen_geo_label',
      detailKey: 'adj_audit_screen_geo_detail',
    });
  }

  const consistencyPenalty = Math.min(12, rawConsistencyPenalty);
  const consistencyCount = adjustments.filter((a) => a.kind === 'consistency').length;
  const consistencyStatus: ConsistencyStatus =
    consistencyPenalty >= 5
      ? 'spoofing_suspected'
      : consistencyCount > 0
      ? 'minor_mismatch'
      : 'consistent';

  const totalScore = Math.min(
    100,
    Math.max(0, Math.round(baseScore - protectionCredit + consistencyPenalty))
  );

  let rating = 'Low';
  if (totalScore >= 75) rating = 'Critical';
  else if (totalScore >= 50) rating = 'High';
  else if (totalScore >= 25) rating = 'Medium';

  const summaryStats = {
    totalSignals: factors.length,
    exposedCount: factors.filter((f) => f.status === 'exposed').length,
    protectedCount: factors.filter((f) => f.status === 'protected').length,
    anomalyCount: factors.filter((f) => f.status === 'anomaly').length + consistencyCount,
    configurableCount: factors.filter(
      (f) =>
        (f.status === 'exposed' || f.status === 'anomaly') &&
        (f.actionability === 'configurable' || f.actionability === 'browser_setting')
    ).length,
  };

  return {
    totalScore,
    rating,
    factors,
    categoryScores,
    baseScore,
    protectionCredit,
    consistencyPenalty,
    consistencyStatus,
    weights,
    adjustments,
    summaryStats,
  };
};
