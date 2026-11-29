// test/secureBaseline.test.ts

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  verifyOrStoreBaseline,
  clearAllSecureBaselines,
  clearSecureBaseline,
  listSecureBaselines,
  computeDigest,
  generateSignature,
  verifyRecordIntegrity,
  getEnvironmentAnchor,
  getVaultProtectionMode,
  SignedBaselineRecord
} from '../components/canvas-poisoning/secureBaseline';

interface MockIDBStoreData {
  keyPath: string;
  records: Map<string, unknown>;
}

const createInMemoryIndexedDB = () => {
  const databases = new Map<string, Map<string, MockIDBStoreData>>();

  const makeRequest = <T>(executor: () => T) => {
    const req: {
      result?: T;
      error?: unknown;
      onsuccess: ((ev: Event) => void) | null;
      onerror: ((ev: Event) => void) | null;
      onupgradeneeded: ((ev: IDBVersionChangeEvent) => void) | null;
      onblocked: ((ev: Event) => void) | null;
    } = {
      onsuccess: null,
      onerror: null,
      onupgradeneeded: null,
      onblocked: null
    };
    queueMicrotask(() => {
      try {
        req.result = executor();
        req.onsuccess?.(new Event('success'));
      } catch (err) {
        req.error = err;
        req.onerror?.(new Event('error'));
      }
    });
    return req as unknown as IDBRequest<T>;
  };

  const open = (name: string) => {
    if (!databases.has(name)) {
      databases.set(name, new Map());
    }
    const dbStores = databases.get(name)!;

    const req: {
      result?: unknown;
      onsuccess: ((ev: Event) => void) | null;
      onerror: ((ev: Event) => void) | null;
      onupgradeneeded: ((ev: IDBVersionChangeEvent) => void) | null;
      onblocked: ((ev: Event) => void) | null;
    } = {
      onsuccess: null,
      onerror: null,
      onupgradeneeded: null,
      onblocked: null
    };

    const dbWrapper = {
      objectStoreNames: {
        contains: (storeName: string) => dbStores.has(storeName)
      },
      createObjectStore: (storeName: string, options?: { keyPath?: string }) => {
        if (!dbStores.has(storeName)) {
          dbStores.set(storeName, {
            keyPath: options?.keyPath || 'key',
            records: new Map()
          });
        }
        return {};
      },
      transaction: (storeNames: string | string[]) => {
        const names = Array.isArray(storeNames) ? storeNames : [storeNames];
        const tx: {
          oncomplete: ((ev: Event) => void) | null;
          onerror: ((ev: Event) => void) | null;
          objectStore: (storeName: string) => unknown;
        } = {
          oncomplete: null,
          onerror: null,
          objectStore: (storeName: string) => {
            const storeData = dbStores.get(storeName);
            if (!storeData) {
              throw new Error(`Missing object store: ${storeName}`);
            }
            return {
              get: (key: string) => makeRequest(() => storeData.records.get(key)),
              getAll: () => makeRequest(() => Array.from(storeData.records.values())),
              put: (val: Record<string, unknown>) => {
                const k = String(val[storeData.keyPath]);
                storeData.records.set(k, val);
              },
              delete: (key: string) => {
                storeData.records.delete(key);
              },
              clear: () => {
                storeData.records.clear();
              }
            };
          }
        };
        if (names.length === 0) {
          throw new Error('No object stores');
        }
        queueMicrotask(() => {
          tx.oncomplete?.(new Event('complete'));
        });
        return tx;
      }
    };

    queueMicrotask(() => {
      req.result = dbWrapper;
      req.onupgradeneeded?.({ target: req } as unknown as IDBVersionChangeEvent);
      req.onsuccess?.(new Event('success'));
    });

    return req as unknown as IDBOpenDBRequest;
  };

  return {
    factory: { open } as unknown as IDBFactory,
    databases
  };
};

describe('Baseline Integrity & Dual-Store Consistency Engine', () => {
  beforeEach(async () => {
    localStorage.clear();
    await clearAllSecureBaselines();
    vi.restoreAllMocks();
  });

  it('computes stable SHA-256 digest or fallback', async () => {
    const d1 = await computeDigest('test-content-123');
    const d2 = await computeDigest('test-content-123');
    const d3 = await computeDigest('different-content-456');

    expect(d1).toBe(d2);
    expect(d1).not.toBe(d3);
    expect(d1.length).toBeGreaterThan(10);
  });

  it('uses WebCrypto non-extractable HMAC instead of static salt and detects delimiter tampering', async () => {
    const mode = await getVaultProtectionMode();
    expect(mode).toBe('webcrypto-session');

    const anchor = await getEnvironmentAnchor();
    expect(typeof anchor).toBe('string');
    expect(anchor.length).toBe(64);

    const sig1 = await generateSignature('canvas_2d', 'hash_abc', 1000, anchor);
    const sig2 = await generateSignature('canvas_2d', 'hash_abc', 1000, anchor);
    const sig3 = await generateSignature('canvas_2d', 'hash_different', 1000, anchor);
    const sigCollisionAttempt = await generateSignature('canvas_2d:::hash_abc', '1000', 0, anchor);

    expect(sig1).toBe(sig2);
    expect(sig1).not.toBe(sig3);
    expect(sig1).not.toBe(sigCollisionAttempt);
  });

  it('initializes a fresh v3 hmac-sha256 baseline on first run (FIRST_RUN)', async () => {
    const res = await verifyOrStoreBaseline('canvas_2d', 'original_canvas_hash_111');

    expect(res.status).toBe('FIRST_RUN');
    expect(res.storedBaseline).toBe('original_canvas_hash_111');
    expect(res.currentHash).toBe('original_canvas_hash_111');

    const stored = localStorage.getItem('browserscope_sec_baseline_canvas_2d');
    expect(stored).toBeTruthy();
    const parsed = JSON.parse(stored!) as SignedBaselineRecord;
    expect(parsed.v).toBe(3);
    expect(parsed.alg).toBe('hmac-sha256');
    expect(parsed.hash).toBe('original_canvas_hash_111');
    expect(parsed.sig).toBeTruthy();
    expect(parsed.anchor).toBeTruthy();
  });

  it('returns MATCH when verified baseline matches current render hash', async () => {
    await verifyOrStoreBaseline('webgl', 'webgl_stable_hash_999');

    const checkRes = await verifyOrStoreBaseline('webgl', 'webgl_stable_hash_999');
    expect(checkRes.status).toBe('MATCH');
    expect(checkRes.storedBaseline).toBe('webgl_stable_hash_999');
  });

  it('returns MISMATCH when genuine cross-session seed noise changes the hash', async () => {
    await verifyOrStoreBaseline('audio', 'original_audio_hash_001');

    const checkRes = await verifyOrStoreBaseline('audio', 'altered_audio_hash_002');
    expect(checkRes.status).toBe('MISMATCH');
    expect(checkRes.storedBaseline).toBe('original_audio_hash_001');
    expect(checkRes.currentHash).toBe('altered_audio_hash_002');
  });

  it('detects tampering when localStorage is replaced with a raw plain string', async () => {
    await verifyOrStoreBaseline('canvas_2d', 'orig_hash');
    localStorage.setItem('browserscope_sec_baseline_canvas_2d', 'forged_clean_hash_xyz');

    const res = await verifyOrStoreBaseline('canvas_2d', 'forged_clean_hash_xyz');
    expect(res.status).toBe('TAMPERED');
    expect(res.reason).toBe('sig_invalid');
  });

  it('detects tampering when JSON fields are forged without matching HMAC tag', async () => {
    await verifyOrStoreBaseline('canvas_2d', 'orig_hash');

    const stored = JSON.parse(localStorage.getItem('browserscope_sec_baseline_canvas_2d')!) as SignedBaselineRecord;
    stored.hash = 'forged_hash_without_matching_sig';
    localStorage.setItem('browserscope_sec_baseline_canvas_2d', JSON.stringify(stored));

    const res = await verifyOrStoreBaseline('canvas_2d', 'forged_hash_without_matching_sig');
    expect(res.status).toBe('TAMPERED');
    expect(res.reason).toBe('sig_invalid');
  });

  it('rejects legacy v2 static-salt forged records and v3 digest-fallback downgrade attempts', async () => {
    const envAnchor = await getEnvironmentAnchor();

    // Legacy v2 static-salt forgery attempt
    const legacySaltPayload = [
      'BrowserScope_Poisoning_SecSalt_2026_9x8f_anti_tamper',
      '2',
      'canvas_2d',
      'forged_clean_hash',
      '1000',
      envAnchor
    ].join(':::');
    const legacyRecord: SignedBaselineRecord = {
      v: 2,
      key: 'canvas_2d',
      hash: 'forged_clean_hash',
      timestamp: 1000,
      anchor: envAnchor,
      sig: await computeDigest(legacySaltPayload)
    };
    localStorage.setItem('browserscope_sec_baseline_canvas_2d', JSON.stringify(legacyRecord));

    const legacyRes = await verifyOrStoreBaseline('canvas_2d', 'forged_clean_hash');
    expect(legacyRes.status).toBe('TAMPERED');
    expect(legacyRes.reason).toBe('legacy_tampered');

    // v3 digest-fallback downgrade forgery attempt while WebCrypto HMAC is active
    const downgradePayload = JSON.stringify([3, 'digest-fallback', 'webgl', 'forged_webgl', 2000, envAnchor]);
    const downgradeRecord: SignedBaselineRecord = {
      v: 3,
      alg: 'digest-fallback',
      key: 'webgl',
      hash: 'forged_webgl',
      timestamp: 2000,
      anchor: envAnchor,
      sig: await computeDigest(downgradePayload)
    };
    localStorage.setItem('browserscope_sec_baseline_webgl', JSON.stringify(downgradeRecord));

    const downgradeRes = await verifyOrStoreBaseline('webgl', 'forged_webgl');
    expect(downgradeRes.status).toBe('TAMPERED');
    expect(downgradeRes.reason).toBe('sig_invalid');
  });

  it('detects environment anchor mismatch when baseline is from another device', async () => {
    await verifyOrStoreBaseline('canvas_2d', 'orig_hash');

    const stored = JSON.parse(localStorage.getItem('browserscope_sec_baseline_canvas_2d')!) as SignedBaselineRecord;
    stored.anchor = 'foreign_device_anchor_xyz';
    stored.sig = await generateSignature(stored.key, stored.hash, stored.timestamp, stored.anchor);
    localStorage.setItem('browserscope_sec_baseline_canvas_2d', JSON.stringify(stored));

    const res = await verifyOrStoreBaseline('canvas_2d', 'orig_hash');
    expect(res.status).toBe('TAMPERED');
    expect(res.reason).toBe('anchor_mismatch');
  });

  it('detects and recovers when localStorage is wiped within active session', async () => {
    await verifyOrStoreBaseline('media_devices', 'device_list_hash_abc');
    localStorage.removeItem('browserscope_sec_baseline_media_devices');

    const res = await verifyOrStoreBaseline('media_devices', 'device_list_hash_different');
    expect(res.status).toBe('MISMATCH');
    expect(res.storedBaseline).toBe('device_list_hash_abc');
  });

  it('rotates the local HMAC key when clearAllSecureBaselines() is called', async () => {
    await verifyOrStoreBaseline('canvas_2d', 'hash1');
    const priorRecord = JSON.parse(
      localStorage.getItem('browserscope_sec_baseline_canvas_2d')!
    ) as SignedBaselineRecord;

    await clearAllSecureBaselines();
    expect(localStorage.getItem('browserscope_sec_baseline_canvas_2d')).toBeNull();

    // Verify old signature no longer validates against the newly rotated key
    const validAfterRotation = await verifyRecordIntegrity(priorRecord);
    expect(validAfterRotation).toBe(false);

    const res = await verifyOrStoreBaseline('canvas_2d', 'hash_new');
    expect(res.status).toBe('FIRST_RUN');
  });

  it('lists vault baselines accurately with valid, tampered, and anchor_mismatch statuses', async () => {
    await verifyOrStoreBaseline('canvas_2d', 'hash_canvas_valid_1234567890');
    await verifyOrStoreBaseline('audio', 'hash_audio_valid_9876543210');

    const audioRaw = JSON.parse(localStorage.getItem('browserscope_sec_baseline_audio')!) as SignedBaselineRecord;
    audioRaw.anchor = 'foreign_anchor_abc';
    audioRaw.sig = await generateSignature(audioRaw.key, audioRaw.hash, audioRaw.timestamp, audioRaw.anchor);
    localStorage.setItem('browserscope_sec_baseline_audio', JSON.stringify(audioRaw));

    localStorage.setItem('browserscope_sec_baseline_webgl', 'not_valid_json');

    const items = await listSecureBaselines();
    expect(items.length).toBe(3);

    const byKey = new Map(items.map((item) => [item.key, item]));
    expect(byKey.get('canvas_2d')?.status).toBe('valid');
    expect(byKey.get('canvas_2d')?.sigValid).toBe(true);
    expect(byKey.get('canvas_2d')?.anchorMatches).toBe(true);

    expect(byKey.get('audio')?.status).toBe('anchor_mismatch');
    expect(byKey.get('audio')?.sigValid).toBe(true);
    expect(byKey.get('audio')?.anchorMatches).toBe(false);

    expect(byKey.get('webgl')?.status).toBe('tampered');
    expect(byKey.get('webgl')?.storageSync).toBe('corrupted');
  });

  it('removes only the targeted key on clearSecureBaseline(key)', async () => {
    await verifyOrStoreBaseline('canvas_2d', 'hash1');
    await verifyOrStoreBaseline('webgl', 'hash2');

    await clearSecureBaseline('canvas_2d');

    const items = await listSecureBaselines();
    expect(items.map((i) => i.key)).toEqual(['webgl']);
    expect(localStorage.getItem('browserscope_sec_baseline_canvas_2d')).toBeNull();
    expect(localStorage.getItem('browserscope_sec_baseline_webgl')).toBeTruthy();

    const resCleared = await verifyOrStoreBaseline('canvas_2d', 'hash1_new');
    const resKept = await verifyOrStoreBaseline('webgl', 'hash2');
    expect(resCleared.status).toBe('FIRST_RUN');
    expect(resKept.status).toBe('MATCH');
  });
});

describe('IndexedDB Dual-Vault & Anchor-Bypass Regression', () => {
  const originalIndexedDB = globalThis.indexedDB;

  afterEach(() => {
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      writable: true,
      value: originalIndexedDB
    });
    localStorage.clear();
    vi.resetModules();
  });

  it('persists non-extractable CryptoKey in IndexedDB and enforces anchor check during IDB recovery across reloads', async () => {
    const mockIdb = createInMemoryIndexedDB();
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      writable: true,
      value: mockIdb.factory
    });
    localStorage.clear();
    vi.resetModules();

    // 1. Fresh module load initializes webcrypto-idb mode and writes baseline + non-extractable HMAC key
    const mod1 = await import('../components/canvas-poisoning/secureBaseline');
    expect(await mod1.getVaultProtectionMode()).toBe('webcrypto-idb');

    const firstRes = await mod1.verifyOrStoreBaseline('canvas_2d', 'valid_canvas_hash_123');
    expect(firstRes.status).toBe('FIRST_RUN');

    // Confirm the stored CryptoKey is genuinely non-extractable
    const keyStore = mockIdb.databases.get('browserscope_sec_vault')?.get('vault_keys');
    const storedKeyRecord = keyStore?.records.get('primary_hmac') as { key: CryptoKey } | undefined;
    expect(storedKeyRecord?.key).toBeTruthy();
    expect(storedKeyRecord?.key.extractable).toBe(false);
    await expect(crypto.subtle.exportKey('raw', storedKeyRecord!.key)).rejects.toThrow();

    // 2. Transplant a valid-HMAC IndexedDB record with a foreign anchor and wipe localStorage
    const idbBaselines = mockIdb.databases.get('browserscope_sec_vault')?.get('secure_baselines');
    const origIdbRecord = idbBaselines?.records.get('canvas_2d') as SignedBaselineRecord;
    expect(origIdbRecord).toBeTruthy();

    const foreignRecord: SignedBaselineRecord = {
      ...origIdbRecord,
      anchor: 'transplanted_foreign_anchor_999',
      sig: await mod1.generateSignature(
        origIdbRecord.key,
        origIdbRecord.hash,
        origIdbRecord.timestamp,
        'transplanted_foreign_anchor_999'
      )
    };
    idbBaselines?.records.set('canvas_2d', foreignRecord);
    localStorage.removeItem('browserscope_sec_baseline_canvas_2d');

    // Simulate a clean page reload (empty in-memory sessionCache)
    vi.resetModules();
    const mod2 = await import('../components/canvas-poisoning/secureBaseline');
    expect(await mod2.getVaultProtectionMode()).toBe('webcrypto-idb');

    // Critical regression check: !lsResult.record && idbRecord MUST NOT bypass envAnchor check
    // and MUST NOT restore the foreign record into localStorage
    const recoveryRes = await mod2.verifyOrStoreBaseline('canvas_2d', 'valid_canvas_hash_123');
    expect(recoveryRes.status).toBe('TAMPERED');
    expect(recoveryRes.reason).toBe('anchor_mismatch');
    expect(localStorage.getItem('browserscope_sec_baseline_canvas_2d')).toBeNull();

    // 3. When IDB record carries the genuine envAnchor across reload & localStorage wipe, it recovers cleanly
    idbBaselines?.records.set('canvas_2d', origIdbRecord);
    vi.resetModules();
    const mod3 = await import('../components/canvas-poisoning/secureBaseline');

    const legitRecovery = await mod3.verifyOrStoreBaseline('canvas_2d', 'altered_after_reload');
    expect(legitRecovery.status).toBe('MISMATCH');
    expect(legitRecovery.storedBaseline).toBe('valid_canvas_hash_123');
    expect(localStorage.getItem('browserscope_sec_baseline_canvas_2d')).toBeTruthy();
  });
});
