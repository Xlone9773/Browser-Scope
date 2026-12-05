// components/canvas-poisoning/secureBaseline.ts

import { BaselineInspectItem, BaselineScope } from './types';
import { hashString } from './utils';

export type IntegrityAlgorithm = 'hmac-sha256' | 'digest-fallback';
export type VaultProtectionMode = 'webcrypto-idb' | 'webcrypto-session' | 'checksum-fallback';

export interface SignedBaselineRecord {
  v: number;
  alg?: IntegrityAlgorithm;
  scope?: BaselineScope;
  key: string;
  hash: string;
  timestamp: number;
  anchor: string;
  sig: string;
}

export interface BaselineVerificationResult {
  status: 'MATCH' | 'MISMATCH' | 'FIRST_RUN' | 'TAMPERED';
  scope?: BaselineScope;
  reason?: 'sig_invalid' | 'desync_storage' | 'anchor_mismatch' | 'legacy_tampered';
  storedBaseline?: string;
  currentHash: string;
}

const SEC_VERSION = 4;
const IDB_NAME = 'browserscope_sec_vault';
const IDB_VERSION = 2;
const IDB_STORE = 'secure_baselines';
const IDB_KEY_STORE = 'vault_keys';
const IDB_KEY_ID = 'primary_hmac';
const LS_PREFIX = 'browserscope_sec_baseline_';

// In-Memory Session Cache (freezes baseline during the active browser session)
const sessionCache = new Map<string, SignedBaselineRecord>();

interface SigningContext {
  mode: VaultProtectionMode;
  alg: IntegrityAlgorithm;
  hmacKey: CryptoKey | null;
}

interface StoredVaultKeyRecord {
  id: string;
  key: CryptoKey;
  createdAt: number;
}

let signingContextPromise: Promise<SigningContext> | null = null;

const bytesToHex = (buffer: ArrayBuffer): string => {
  const bytes = new Uint8Array(buffer);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
};

const hexToUint8Array = (hex: string): Uint8Array<ArrayBuffer> | null => {
  if (!/^[0-9a-f]+$/i.test(hex) || hex.length % 2 !== 0) {
    return null;
  }
  const buffer = new ArrayBuffer(hex.length / 2);
  const out = new Uint8Array(buffer);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
};

const isValidScope = (scope: unknown): scope is BaselineScope =>
  scope === 'persistent' || scope === 'session';

const canonicalIntegrityPayload = (
  v: number,
  alg: IntegrityAlgorithm,
  scope: BaselineScope,
  key: string,
  hash: string,
  timestamp: number,
  anchor: string
): string => JSON.stringify([v, alg, scope, key, hash, timestamp, anchor]);

/**
 * SHA-256 Digest using Web Crypto API with deterministic fallback
 */
export const computeDigest = async (content: string): Promise<string> => {
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
    try {
      const msgBuffer = new TextEncoder().encode(content);
      const hashBuffer = await crypto.subtle.digest('SHA-256', msgBuffer);
      return bytesToHex(hashBuffer);
    } catch {
      // Fallback
    }
  }

  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < content.length; i++) {
    const ch = content.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const combined = 4294967296 * (2097151 & h2) + (h1 >>> 0);
  return combined.toString(16) + hashString(content);
};

// ================= IndexedDB Dual Vault Helpers =================

let idbPromise: Promise<IDBDatabase | null> | null = null;

const getIDB = (): Promise<IDBDatabase | null> => {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (!idbPromise) {
    idbPromise = new Promise<IDBDatabase | null>((resolve) => {
      try {
        const req = indexedDB.open(IDB_NAME, IDB_VERSION);
        req.onupgradeneeded = (e) => {
          const db = (e.target as IDBOpenDBRequest).result;
          if (!db.objectStoreNames.contains(IDB_STORE)) {
            db.createObjectStore(IDB_STORE, { keyPath: 'key' });
          }
          if (!db.objectStoreNames.contains(IDB_KEY_STORE)) {
            db.createObjectStore(IDB_KEY_STORE, { keyPath: 'id' });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => {
          idbPromise = null;
          resolve(null);
        };
        req.onblocked = () => {
          idbPromise = null;
          resolve(null);
        };
      } catch {
        idbPromise = null;
        resolve(null);
      }
    });
  }
  return idbPromise;
};

const isNonExtractableHmacKey = (candidate: unknown): candidate is CryptoKey => {
  if (!candidate || typeof candidate !== 'object') return false;
  const keyObj = candidate as {
    type?: string;
    extractable?: boolean;
    algorithm?: { name?: string; hash?: { name?: string } };
    usages?: readonly string[];
  };
  return (
    keyObj.type === 'secret' &&
    keyObj.extractable === false &&
    keyObj.algorithm?.name === 'HMAC' &&
    (!keyObj.algorithm.hash || keyObj.algorithm.hash.name === 'SHA-256') &&
    (!Array.isArray(keyObj.usages) ||
      (keyObj.usages.includes('sign') && keyObj.usages.includes('verify')))
  );
};

const loadPersistedHmacKey = async (db: IDBDatabase): Promise<CryptoKey | null> => {
  return new Promise<CryptoKey | null>((resolve) => {
    try {
      const tx = db.transaction(IDB_KEY_STORE, 'readonly');
      const store = tx.objectStore(IDB_KEY_STORE);
      const req = store.get(IDB_KEY_ID);
      req.onsuccess = () => {
        const result = req.result as StoredVaultKeyRecord | undefined;
        resolve(result && isNonExtractableHmacKey(result.key) ? result.key : null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
};

const savePersistedHmacKey = async (db: IDBDatabase, key: CryptoKey): Promise<boolean> => {
  return new Promise<boolean>((resolve) => {
    try {
      const tx = db.transaction(IDB_KEY_STORE, 'readwrite');
      const store = tx.objectStore(IDB_KEY_STORE);
      const record: StoredVaultKeyRecord = {
        id: IDB_KEY_ID,
        key,
        createdAt: Date.now()
      };
      store.put(record);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
};

const initSigningContext = async (): Promise<SigningContext> => {
  if (
    typeof crypto === 'undefined' ||
    !crypto.subtle ||
    typeof crypto.subtle.generateKey !== 'function' ||
    typeof crypto.subtle.sign !== 'function' ||
    typeof crypto.subtle.verify !== 'function' ||
    typeof TextEncoder === 'undefined'
  ) {
    return {
      mode: 'checksum-fallback',
      alg: 'digest-fallback',
      hmacKey: null
    };
  }

  try {
    const db = await getIDB();
    if (db && db.objectStoreNames.contains(IDB_KEY_STORE)) {
      const existingKey = await loadPersistedHmacKey(db);
      if (existingKey) {
        return {
          mode: 'webcrypto-idb',
          alg: 'hmac-sha256',
          hmacKey: existingKey
        };
      }

      const freshKey = await crypto.subtle.generateKey(
        { name: 'HMAC', hash: 'SHA-256' },
        false, // Non-extractable: JS/DevTools cannot call exportKey()
        ['sign', 'verify']
      );

      const persisted = await savePersistedHmacKey(db, freshKey);
      return {
        mode: persisted ? 'webcrypto-idb' : 'webcrypto-session',
        alg: 'hmac-sha256',
        hmacKey: freshKey
      };
    }

    const sessionKey = await crypto.subtle.generateKey(
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign', 'verify']
    );
    return {
      mode: 'webcrypto-session',
      alg: 'hmac-sha256',
      hmacKey: sessionKey
    };
  } catch {
    return {
      mode: 'checksum-fallback',
      alg: 'digest-fallback',
      hmacKey: null
    };
  }
};

const getSigningContext = (): Promise<SigningContext> => {
  if (!signingContextPromise) {
    signingContextPromise = initSigningContext();
  }
  return signingContextPromise;
};

/**
 * Returns the active browser-local integrity protection mode for Vault UI display.
 */
export const getVaultProtectionMode = async (): Promise<VaultProtectionMode> => {
  const ctx = await getSigningContext();
  return ctx.mode;
};

/**
 * Generates an environment anchor digest from stable hardware/display/locale attributes.
 */
export const getEnvironmentAnchor = async (): Promise<string> => {
  const parts: string[] = [];

  if (typeof screen !== 'undefined') {
    parts.push(String(screen.colorDepth || 0));
    parts.push(String(screen.pixelDepth || 0));
  }

  if (typeof navigator !== 'undefined') {
    parts.push(String(navigator.hardwareConcurrency || 0));
    parts.push(String((navigator as unknown as { deviceMemory?: number }).deviceMemory || 0));
    parts.push(String(navigator.maxTouchPoints || 0));
    parts.push(String(navigator.platform || ''));
    parts.push(String(navigator.languages ? navigator.languages.join(',') : navigator.language || ''));
  }

  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
    if (gl && gl instanceof WebGLRenderingContext) {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      if (ext) {
        parts.push(String(gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) || ''));
        parts.push(String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || ''));
      }
    }
  } catch {
    // Ignore context failure
  }

  return computeDigest(JSON.stringify(parts));
};

/**
 * Generates an integrity tag for a baseline record using a non-extractable
 * WebCrypto HMAC-SHA256 key (or unkeyed SHA-256 digest fallback when SubtleCrypto is unavailable).
 */
export const generateSignature = async (
  key: string,
  hash: string,
  timestamp: number,
  anchor: string,
  options?: { v?: number; alg?: IntegrityAlgorithm; scope?: BaselineScope }
): Promise<string> => {
  const ctx = await getSigningContext();
  const version = options?.v ?? SEC_VERSION;
  const alg = options?.alg ?? ctx.alg;
  const scope: BaselineScope =
    options?.scope ?? (ctx.mode === 'webcrypto-session' ? 'session' : 'persistent');
  const payload = canonicalIntegrityPayload(version, alg, scope, key, hash, timestamp, anchor);

  if (alg === 'hmac-sha256' && ctx.hmacKey && typeof TextEncoder !== 'undefined') {
    const encoded = new TextEncoder().encode(payload);
    const macBuffer = await crypto.subtle.sign('HMAC', ctx.hmacKey, encoded);
    return bytesToHex(macBuffer);
  }

  return computeDigest(payload);
};

/**
 * Verifies integrity tag, schema version, scope, and anti-downgrade algorithm rules for a baseline record.
 */
export const verifyRecordIntegrity = async (record: SignedBaselineRecord): Promise<boolean> => {
  if (
    !record ||
    typeof record !== 'object' ||
    typeof record.v !== 'number' ||
    !isValidScope(record.scope) ||
    typeof record.key !== 'string' ||
    typeof record.hash !== 'string' ||
    typeof record.timestamp !== 'number' ||
    !Number.isFinite(record.timestamp) ||
    typeof record.anchor !== 'string' ||
    typeof record.sig !== 'string' ||
    record.sig.length === 0
  ) {
    return false;
  }

  if (record.v !== SEC_VERSION) {
    return false;
  }

  const ctx = await getSigningContext();
  const recordAlg = record.alg;

  // Anti-downgrade: when WebCrypto HMAC is active, never accept digest-fallback or untyped records
  if (ctx.alg === 'hmac-sha256') {
    if (recordAlg !== 'hmac-sha256' || !ctx.hmacKey || typeof TextEncoder === 'undefined') {
      return false;
    }
    const sigBytes = hexToUint8Array(record.sig);
    if (!sigBytes) return false;
    try {
      const payload = canonicalIntegrityPayload(
        record.v,
        recordAlg,
        record.scope,
        record.key,
        record.hash,
        record.timestamp,
        record.anchor
      );
      const encoded = new TextEncoder().encode(payload);
      return await crypto.subtle.verify('HMAC', ctx.hmacKey, sigBytes, encoded);
    } catch {
      return false;
    }
  }

  if (recordAlg !== 'digest-fallback') {
    return false;
  }
  const expected = await computeDigest(
    canonicalIntegrityPayload(
      record.v,
      recordAlg,
      record.scope,
      record.key,
      record.hash,
      record.timestamp,
      record.anchor
    )
  );
  return record.sig === expected;
};

const getIdbRecord = async (key: string): Promise<SignedBaselineRecord | null> => {
  try {
    const db = await getIDB();
    if (!db) return null;
    return new Promise<SignedBaselineRecord | null>((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const store = tx.objectStore(IDB_STORE);
        const req = store.get(key);
        req.onsuccess = () => resolve((req.result as SignedBaselineRecord | undefined) || null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  } catch {
    return null;
  }
};

const getAllIdbRecords = async (): Promise<SignedBaselineRecord[]> => {
  try {
    const db = await getIDB();
    if (!db) return [];
    return new Promise<SignedBaselineRecord[]>((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const store = tx.objectStore(IDB_STORE);
        const req = store.getAll();
        req.onsuccess = () => resolve(Array.isArray(req.result) ? (req.result as SignedBaselineRecord[]) : []);
        req.onerror = () => resolve([]);
      } catch {
        resolve([]);
      }
    });
  } catch {
    return [];
  }
};

const setIdbRecord = async (record: SignedBaselineRecord): Promise<void> => {
  try {
    const db = await getIDB();
    if (!db) return;
    return new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        const store = tx.objectStore(IDB_STORE);
        store.put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  } catch {
    // Ignore IDB errors
  }
};

const deleteIdbRecord = async (key: string): Promise<void> => {
  try {
    const db = await getIDB();
    if (!db) return;
    return new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        const store = tx.objectStore(IDB_STORE);
        store.delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  } catch {
    // Ignore
  }
};

const clearIdbStores = async (clearKeys: boolean): Promise<void> => {
  try {
    const db = await getIDB();
    if (!db) return;
    const stores = clearKeys && db.objectStoreNames.contains(IDB_KEY_STORE)
      ? [IDB_STORE, IDB_KEY_STORE]
      : [IDB_STORE];
    return new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(stores, 'readwrite');
        stores.forEach((storeName) => {
          tx.objectStore(storeName).clear();
        });
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  } catch {
    // Ignore
  }
};

// ================= LocalStorage Helpers =================

const getStorageKey = (key: string) => `${LS_PREFIX}${key}`;

const getLocalStorageRecord = (
  key: string
): { record: SignedBaselineRecord | null; raw: string | null; isTamperedRaw: boolean } => {
  if (typeof localStorage === 'undefined') return { record: null, raw: null, isTamperedRaw: false };
  try {
    const raw = localStorage.getItem(getStorageKey(key));
    if (!raw) return { record: null, raw: null, isTamperedRaw: false };

    try {
      const parsed = JSON.parse(raw) as Partial<SignedBaselineRecord> | null;
      if (
        parsed &&
        typeof parsed === 'object' &&
        parsed.key === key &&
        typeof parsed.v === 'number' &&
        typeof parsed.timestamp === 'number' &&
        typeof parsed.anchor === 'string' &&
        typeof parsed.sig === 'string' &&
        parsed.sig.length > 0 &&
        typeof parsed.hash === 'string' &&
        parsed.hash.length > 0
      ) {
        return { record: parsed as SignedBaselineRecord, raw, isTamperedRaw: false };
      }
    } catch {
      // JSON parse error means external corruption/tampering
    }
    return { record: null, raw, isTamperedRaw: true };
  } catch {
    return { record: null, raw: null, isTamperedRaw: false };
  }
};

const setLocalStorageRecord = (record: SignedBaselineRecord): void => {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(getStorageKey(record.key), JSON.stringify(record));
  } catch {
    // Ignore storage quota errors
  }
};

const removeLocalStorageRecord = (key: string): void => {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(getStorageKey(key));
  } catch {
    // Ignore storage errors
  }
};

const recordsMatchExactly = (a: SignedBaselineRecord, b: SignedBaselineRecord): boolean =>
  a.v === b.v &&
  (a.alg || 'digest-fallback') === (b.alg || 'digest-fallback') &&
  a.scope === b.scope &&
  a.key === b.key &&
  a.hash === b.hash &&
  a.timestamp === b.timestamp &&
  a.anchor === b.anchor &&
  a.sig === b.sig;

// ================= Main Verification Engine =================

export const verifyOrStoreBaseline = async (
  key: string,
  currentHash: string
): Promise<BaselineVerificationResult> => {
  const ctx = await getSigningContext();
  const activeScope: BaselineScope = ctx.mode === 'webcrypto-session' ? 'session' : 'persistent';
  const envAnchor = await getEnvironmentAnchor();
  const cached = sessionCache.get(key);

  let lsResult = getLocalStorageRecord(key);
  let idbRecord = await getIdbRecord(key);

  if (lsResult.isTamperedRaw) {
    return {
      status: 'TAMPERED',
      reason: 'sig_invalid',
      currentHash
    };
  }

  // Ephemeral session HMAC keys cannot verify records across reloads. If a current-version
  // session-scoped leftover exists in storage on a fresh load while running in webcrypto-session
  // mode, clean it up so the app re-calibrates (FIRST_RUN) rather than raising a false alarm.
  if (activeScope === 'session' && !cached) {
    if (lsResult.record?.v === SEC_VERSION && lsResult.record?.scope === 'session') {
      removeLocalStorageRecord(key);
      lsResult = { record: null, raw: null, isTamperedRaw: false };
    }
    if (idbRecord?.v === SEC_VERSION && idbRecord?.scope === 'session') {
      await deleteIdbRecord(key);
      idbRecord = null;
    }
  }

  if (!lsResult.record && !idbRecord && !cached) {
    const timestamp = Date.now();
    const signature = await generateSignature(key, currentHash, timestamp, envAnchor, {
      v: SEC_VERSION,
      alg: ctx.alg,
      scope: activeScope
    });
    const newRecord: SignedBaselineRecord = {
      v: SEC_VERSION,
      alg: ctx.alg,
      scope: activeScope,
      key,
      hash: currentHash,
      timestamp,
      anchor: envAnchor,
      sig: signature
    };

    sessionCache.set(key, newRecord);
    if (activeScope === 'persistent') {
      setLocalStorageRecord(newRecord);
      await setIdbRecord(newRecord);
    }

    return {
      status: 'FIRST_RUN',
      scope: activeScope,
      storedBaseline: currentHash,
      currentHash
    };
  }

  const baselineRecord = lsResult.record || idbRecord || cached;
  if (!baselineRecord) {
    return {
      status: 'TAMPERED',
      reason: 'desync_storage',
      currentHash
    };
  }

  // 1. Verify schema version, scope, & HMAC/digest integrity BEFORE any repair write
  if (typeof baselineRecord.v === 'number' && baselineRecord.v < SEC_VERSION) {
    return {
      status: 'TAMPERED',
      reason: 'legacy_tampered',
      storedBaseline: baselineRecord.hash,
      currentHash
    };
  }

  if (activeScope === 'persistent' && baselineRecord.scope === 'session') {
    return {
      status: 'TAMPERED',
      reason: 'sig_invalid',
      storedBaseline: baselineRecord.hash,
      currentHash
    };
  }

  if (!(await verifyRecordIntegrity(baselineRecord))) {
    return {
      status: 'TAMPERED',
      reason: 'sig_invalid',
      storedBaseline: baselineRecord.hash,
      currentHash
    };
  }

  // 2. Verify cross-storage consistency when both IndexedDB and LocalStorage copies exist
  if (lsResult.record && idbRecord) {
    const idbValid = await verifyRecordIntegrity(idbRecord);
    if (!idbValid || !recordsMatchExactly(lsResult.record, idbRecord)) {
      return {
        status: 'TAMPERED',
        reason: 'desync_storage',
        storedBaseline: idbRecord.hash,
        currentHash
      };
    }
  }

  // 3. Verify environment anchor BEFORE any LocalStorage / IndexedDB recovery write
  if (baselineRecord.anchor !== envAnchor) {
    return {
      status: 'TAMPERED',
      reason: 'anchor_mismatch',
      storedBaseline: baselineRecord.hash,
      currentHash
    };
  }

  // 4. Verify active in-session frozen cache consistency
  if (cached && !recordsMatchExactly(cached, baselineRecord)) {
    return {
      status: 'TAMPERED',
      reason: 'desync_storage',
      storedBaseline: cached.hash,
      currentHash
    };
  }

  // 5. All checks passed; keep persistent baselines synced across stores, never persist session-only records
  const effectiveScope: BaselineScope = baselineRecord.scope ?? activeScope;
  sessionCache.set(key, baselineRecord);
  if (effectiveScope === 'persistent' && activeScope === 'persistent') {
    if (!lsResult.record) setLocalStorageRecord(baselineRecord);
    if (!idbRecord) await setIdbRecord(baselineRecord);
  }

  if (baselineRecord.hash === currentHash) {
    return {
      status: 'MATCH',
      scope: effectiveScope,
      storedBaseline: baselineRecord.hash,
      currentHash
    };
  }
  return {
    status: 'MISMATCH',
    scope: effectiveScope,
    storedBaseline: baselineRecord.hash,
    currentHash
  };
};

/**
 * Inspects all stored baselines across localStorage, IndexedDB, & session memory for Vault UI.
 */
export const listSecureBaselines = async (): Promise<BaselineInspectItem[]> => {
  const ctx = await getSigningContext();
  const activeScope: BaselineScope = ctx.mode === 'webcrypto-session' ? 'session' : 'persistent';
  const envAnchor = await getEnvironmentAnchor();
  const idbRecords = await getAllIdbRecords();
  const idbMap = new Map<string, SignedBaselineRecord>();
  idbRecords.forEach((rec) => {
    if (rec && rec.key) idbMap.set(rec.key, rec);
  });

  const allKeys = new Set<string>([...idbMap.keys(), ...sessionCache.keys()]);
  if (typeof localStorage !== 'undefined') {
    for (let i = 0; i < localStorage.length; i++) {
      const fullKey = localStorage.key(i);
      if (fullKey && fullKey.startsWith(LS_PREFIX)) {
        allKeys.add(fullKey.slice(LS_PREFIX.length));
      }
    }
  }

  const items: BaselineInspectItem[] = [];
  for (const key of allKeys) {
    const lsRes = getLocalStorageRecord(key);
    const idbRec = idbMap.get(key) || null;
    const cachedRec = sessionCache.get(key) || null;

    if (lsRes.isTamperedRaw) {
      items.push({
        key,
        timestamp: idbRec?.timestamp || cachedRec?.timestamp || 0,
        hashPrefix: (idbRec?.hash || cachedRec?.hash || 'tampered').slice(0, 14),
        sigValid: false,
        anchorMatches: false,
        storageSync: 'corrupted',
        scope: activeScope,
        status: 'tampered'
      });
      continue;
    }

    const record = lsRes.record || idbRec || cachedRec;
    if (!record) continue;

    const recordScope: BaselineScope = record.scope ?? (lsRes.record || idbRec ? 'persistent' : 'session');
    const scopeInvalid = activeScope === 'persistent' && recordScope === 'session';
    const primaryValid = !scopeInvalid && (await verifyRecordIntegrity(record));
    const idbValid = idbRec ? await verifyRecordIntegrity(idbRec) : true;
    const cachedValid = cachedRec ? await verifyRecordIntegrity(cachedRec) : true;
    const sigValid = primaryValid && idbValid && cachedValid;
    const anchorMatches =
      record.anchor === envAnchor &&
      (!idbRec || idbRec.anchor === envAnchor) &&
      (!cachedRec || cachedRec.anchor === envAnchor);

    let storageSync: BaselineInspectItem['storageSync'] = 'synced';
    if (lsRes.record && idbRec) {
      storageSync = recordsMatchExactly(lsRes.record, idbRec) ? 'synced' : 'desync';
    } else if (lsRes.record && !idbRec) {
      storageSync = 'ls_only';
    } else if (!lsRes.record && idbRec) {
      storageSync = 'idb_only';
    } else if (cachedRec) {
      storageSync = 'session_only';
    }

    if (
      storageSync !== 'desync' &&
      cachedRec &&
      ((lsRes.record && !recordsMatchExactly(lsRes.record, cachedRec)) ||
        (idbRec && !recordsMatchExactly(idbRec, cachedRec)))
    ) {
      storageSync = 'desync';
    }

    let status: BaselineInspectItem['status'] = 'valid';
    if (!sigValid || storageSync === 'desync') {
      status = 'tampered';
    } else if (!anchorMatches) {
      status = 'anchor_mismatch';
    }

    items.push({
      key,
      timestamp: record.timestamp,
      hashPrefix: record.hash.length > 16 ? `${record.hash.slice(0, 16)}...` : record.hash,
      sigValid,
      anchorMatches,
      storageSync,
      scope: recordScope,
      status
    });
  }

  return items.sort((a, b) => a.key.localeCompare(b.key));
};

/**
 * Removes a single baseline from In-Memory, IndexedDB, and LocalStorage.
 */
export const clearSecureBaseline = async (key: string): Promise<void> => {
  sessionCache.delete(key);
  await deleteIdbRecord(key);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(getStorageKey(key));
    } catch {
      // Ignore
    }
  }
};

/**
 * Clears all baselines and rotates the browser-local HMAC key.
 */
export const clearAllSecureBaselines = async (): Promise<void> => {
  sessionCache.clear();
  await clearIdbStores(true);
  signingContextPromise = null;

  if (typeof localStorage !== 'undefined') {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (
        k &&
        (k.startsWith(LS_PREFIX) ||
          k.startsWith('browserscope_canvas_baseline_') ||
          k.startsWith('browserscope_webgl_baseline_') ||
          k.startsWith('browserscope_audio_baseline_') ||
          k === 'browserscope_first_media_devices')
      ) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => {
      try {
        localStorage.removeItem(k);
      } catch {
        // Ignore
      }
    });
  }
};
