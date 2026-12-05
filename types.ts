/* types.ts - updated to include NavigatorKeyboard and keyboard in ExtendedNavigator */

export interface NetworkInformation extends EventTarget {
  downlink?: number;
  effectiveType?: 'slow-2g' | '2g' | '3g' | '4g';
  rtt?: number;
  saveData?: boolean;
  type?: 'bluetooth' | 'cellular' | 'ethernet' | 'none' | 'wifi' | 'wimax' | 'other' | 'unknown';
  downlinkMax?: number;
}

export interface BatteryManager extends EventTarget {
    charging: boolean;
    chargingTime: number;
    dischargingTime: number;
    level: number;
    onchargingchange: ((this: BatteryManager, ev: Event) => unknown) | null;
    onchargingtimechange: ((this: BatteryManager, ev: Event) => unknown) | null;
    ondischargingtimechange: ((this: BatteryManager, ev: Event) => unknown) | null;
    onlevelchange: ((this: BatteryManager, ev: Event) => unknown) | null;
}

// Small addition: NavigatorKeyboard shape used by Keyboard Map API (partial)
export interface NavigatorKeyboard {
  // getLayoutMap exists on the Keyboard interface in some browsers;
  // declare minimal shape used by code/tests. Mark optional because not all envs provide it.
  getLayoutMap?: () => Promise<Map<string, string>>;
  // other properties can be added later if needed
}

// Extend the Navigator interface for non-standard or experimental APIs
export interface ExtendedNavigator extends Navigator {
  nfc?: unknown;
  // keyboard may be present or null in some browsers (e.g., Brave), so type as optional | null
  keyboard?: NavigatorKeyboard | null;
  getBattery?: () => Promise<BatteryManager>;
}

export interface CodecInfo {
    name: string;
    supported: boolean;
}

export interface DrmSystem {
    name: string;
    supported: boolean;
}

export interface IntlSupport {
    listFormat: boolean;
    relativeTimeFormat: boolean;
    displayNames: boolean;
    segmenter: boolean;
    pluralRules: boolean;
    collator: boolean;
}

export interface AiReadiness {
    score: number;
    flops: number;
    level: 'Low' | 'Medium' | 'High' | 'Ultra';
}

export type ScoreCategory = 'hardware' | 'browser' | 'screen' | 'media' | 'network';
export type ScoreFactorStatus = 'exposed' | 'protected' | 'anomaly' | 'generic';
export type ScorePriority = 'P0' | 'P1' | 'P2' | 'P3' | 'safe';
export type ScoreActionability = 'configurable' | 'browser_setting' | 'hardware_fixed' | 'anomaly';
export type ConsistencyStatus = 'consistent' | 'minor_mismatch' | 'spoofing_suspected';

export interface ScoreAdjustment {
    id: string;
    kind: 'protection' | 'consistency';
    delta: number;
    severity: 'low' | 'medium' | 'high';
    labelKey: string;
    detailKey: string;
    params?: Record<string, string | number>;
}

export interface ScoreFactor {
    id: string;
    value: string | number;
    score: number;
    maxScore: number;
    weightedScore: number;
    weightedMaxScore: number;
    description?: string;
    category: ScoreCategory;
    status?: ScoreFactorStatus;
    priority?: ScorePriority;
    actionability?: ScoreActionability;
    valueKey?: string;
    valueParams?: Record<string, string | number>;
    remediationKey?: string;
    categoryWeight?: number;
}

export interface FingerprintScore {
    totalScore: number;
    rating: string;
    factors: ScoreFactor[];
    categoryScores: {
        hardware: number;
        browser: number;
        screen: number;
        media: number;
        network: number;
    };
    baseScore?: number;
    protectionCredit?: number;
    consistencyPenalty?: number;
    consistencyStatus?: ConsistencyStatus;
    weights?: Record<ScoreCategory, number>;
    adjustments?: ScoreAdjustment[];
    summaryStats?: {
        totalSignals: number;
        exposedCount: number;
        protectedCount: number;
        anomalyCount: number;
        configurableCount: number;
    };
}

export interface FeatureItem {
  name: string;
  key: string; // for translation lookup
  supported: boolean;
  description: string;
}

export interface BrowserData {
  system: {
    os: string;
    platform: string;
    browserName: string;
    browserVersion: string;
    language: string;
    preferredLanguages: string[];
    userAgent: string;
    cookiesEnabled: boolean;
    doNotTrack: string | null;
    isPwaInstalled: boolean;
    clientHints?: {
        architecture?: string;
        bitness?: string;
        model?: string;
        platformVersion?: string;
        fullVersionList?: { brand: string; version: string }[];
    };
  };
  hardware: {
    cpuCores: number | string;
    cpuModel?: string;
    memory: number | string;
    gpuRenderer: string;
    gpuVendor: string;
    maxTextureSize: number | string;
    batteryLevel: string;
    isCharging: string;
    chargingTime: string;
    dischargingTime: string;
    touchPoints: number;
    audioSampleRate: string;
    screenExtended: boolean;
    gamepads: number;
    gpuPrecision?: {
        vertexHigh: string;
        fragmentHigh: string;
    };
  };
  fingerprints: {
    canvasHash: string;
    canvasImage: string;
    webglHash: string;
    webglRenderer: string;
    webglExtensions: string[];
    audioLatency: string;
    score: FingerprintScore;
  };
  display: {
      resolution: string;
      availableSize: string;
      windowSize: string;
      pixelRatio: number;
      colorDepth: number;
      orientation: string;
      orientationAngle: string;
      darkMode: boolean;
      colorGamut: string;
      hdr: boolean;
      displayMode: string;
  };
  network: {
      online: boolean;
      effectiveType: string;
      type: string;
      downlink: string;
      downlinkMax: string;
      rtt: string;
      saveData: boolean;
      webrtcIp: string;
  };
  security: {
      isBot: boolean;
      gpcEnabled: boolean;
      pdfViewer: boolean;
      secureContext: boolean;
      adBlockEnabled: boolean;
  };
  ai: {
      wasmSupport: boolean;
      wasmSimd: boolean;
      webnn: boolean;
      windowAi: boolean;
      webgpuCompute: boolean;
      readiness: AiReadiness;
  };
  media: {
      video: CodecInfo[];
      audio: CodecInfo[];
      images: CodecInfo[];
      drm: DrmSystem[];
      speechVoices: number;
      audioChannels: number | string;
  };
  storage: {
      quota: string;
      usage: string;
      persisted: boolean;
  };
  localization: {
      timeZone: string;
      locale: string;
      calendar: string;
      numberingSystem: string;
      intlSupport: IntlSupport;
  };
  features: FeatureItem[];
  pwaFeatures: FeatureItem[];
}

export interface GeoPosition {
    latitude: number;
    longitude: number;
    accuracy: number;
    altitude: number | null;
    altitudeAccuracy: number | null;
    heading: number | null;
    speed: number | null;
    isSpoofed?: boolean;
    apparentLat?: number;
    apparentLong?: number;
    apparentAcc?: number;
    realLat?: number;
    realLong?: number;
    realAcc?: number;
}

// Shape Detection API Types
export interface DetectedBarcode {
  boundingBox: DOMRectReadOnly;
  rawValue: string;
  format: string;
  cornerPoints: {x: number, y: number}[];
}

export interface BarcodeDetectorOptions {
  formats?: string[];
}

export interface ExportPayload {
  meta: {
    appName: string;
    version: string;
    exportTime: string;
  };
  permissions: Record<string, string>;
  geolocation: GeoPosition | string;
  data: BrowserData;
}

declare global {
  class BarcodeDetector {
    constructor(options?: BarcodeDetectorOptions);
    static getSupportedFormats(): Promise<string[]>;
    detect(image: ImageBitmapSource): Promise<DetectedBarcode[]>;
  }

  interface ErudaDevTools {
    _theme: string;
    emit(event: string, value: string): void;
  }

  interface ErudaSnippets {
    add(name: string, fn: () => void, desc?: string): void;
  }

  interface ErudaInstance {
    init(options: { container: HTMLElement; useShadowDom?: boolean }): void;
    show(tab?: string): void;
    destroy(): void;
    add(plugin: unknown): void;
    get(name: 'snippets'): ErudaSnippets | undefined;
    get(name: string): unknown;
    position?: () => void;
    _devTools: ErudaDevTools;
  }

  interface Window {
      BarcodeDetector: typeof BarcodeDetector;
      FaceDetector: unknown;
      TextDetector: unknown;
      eruda?: ErudaInstance;
  }
}
