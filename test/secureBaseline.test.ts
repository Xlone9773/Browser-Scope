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

describe('WebCrypto Session Mode (IndexedDB Unavailable)', () => {
  beforeEach(async () => {
    localStorage.clear();
    await clearAllSecureBaselines();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    localStorage.clear();
    vi.resetModules();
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

  it('stores baselines strictly in session memory without persisting to localStorage', async () => {
    const res = await verifyOrStoreBaseline('canvas_2d', 'session_canvas_hash_111');

    expect(res.status).toBe('FIRST_RUN');
    expect(res.scope).toBe('session');
    expect(res.storedBaseline).toBe('session_canvas_hash_111');
    expect(localStorage.getItem('browserscope_sec_baseline_canvas_2d')).toBeNull();

    const items = await listSecureBaselines();
    expect(items.length).toBe(1);
    expect(items[0]).toMatchObject({
      key: 'canvas_2d',
      storageSync: 'session_only',
      scope: 'session',
      sigValid: true,
      anchorMatches: true,
      status: 'valid'
    });
  });

  it('returns MATCH and MISMATCH within the active session without writing to localStorage', async () => {
    await verifyOrStoreBaseline('webgl', 'webgl_stable_hash_999');

    const matchRes = await verifyOrStoreBaseline('webgl', 'webgl_stable_hash_999');
    expect(matchRes.status).toBe('MATCH');
    expect(matchRes.scope).toBe('session');
    expect(localStorage.getItem('browserscope_sec_baseline_webgl')).toBeNull();

    const mismatchRes = await verifyOrStoreBaseline('webgl', 'altered_webgl_hash_002');
    expect(mismatchRes.status).toBe('MISMATCH');
    expect(mismatchRes.scope).toBe('session');
    expect(mismatchRes.storedBaseline).toBe('webgl_stable_hash_999');
    expect(mismatchRes.currentHash).toBe('altered_webgl_hash_002');
    expect(localStorage.getItem('browserscope_sec_baseline_webgl')).toBeNull();
  });

  it('re-establishes FIRST_RUN cleanly after simulated page reload instead of false TAMPERED', async () => {
    const first = await verifyOrStoreBaseline('canvas_2d', 'stable_canvas_hash_abc');
    expect(first.status).toBe('FIRST_RUN');
    expect(first.scope).toBe('session');

    // Simulate page reload (fresh module & new ephemeral HMAC key, empty sessionCache)
    vi.resetModules();
    const reloadedMod = await import('../components/canvas-poisoning/secureBaseline');
    expect(await reloadedMod.getVaultProtectionMode()).toBe('webcrypto-session');

    const afterReload = await reloadedMod.verifyOrStoreBaseline('canvas_2d', 'stable_canvas_hash_abc');
    expect(afterReload.status).toBe('FIRST_RUN');
    expect(afterReload.scope).toBe('session');
    expect(localStorage.getItem('browserscope_sec_baseline_canvas_2d')).toBeNull();
  });

  it('cleans up stale v4 session-scoped localStorage remnants on reload in webcrypto-session mode', async () => {
    const anchor = await getEnvironmentAnchor();
    const staleSessionRecord: SignedBaselineRecord = {
      v: 4,
      alg: 'hmac-sha256',
      scope: 'session',
      key: 'audio',
      hash: 'old_session_audio_hash',
      timestamp: Date.now() - 5000,
      anchor,
      sig: 'deadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef'
    };
    localStorage.setItem('browserscope_sec_baseline_audio', JSON.stringify(staleSessionRecord));

    const res = await verifyOrStoreBaseline('audio', 'fresh_audio_hash');
    expect(res.status).toBe('FIRST_RUN');
    expect(res.scope).toBe('session');
    expect(localStorage.getItem('browserscope_sec_baseline_audio')).toBeNull();
  });

  it('rejects session -> persistent scope tampering cryptographically via HMAC and verifyOrStoreBaseline', async () => {
    const anchor = await getEnvironmentAnchor();
    const ts = Date.now();
    const sessionSig = await generateSignature('webgl', 'hash_session_only', ts, anchor, {
      scope: 'session'
    });
    const legitimateSessionRecord: SignedBaselineRecord = {
      v: 4,
      alg: 'hmac-sha256',
      scope: 'session',
      key: 'webgl',
      hash: 'hash_session_only',
      timestamp: ts,
      anchor,
      sig: sessionSig
    };
    expect(await verifyRecordIntegrity(legitimateSessionRecord)).toBe(true);

    // Flip scope from 'session' -> 'persistent' without re-signing
    const escalatedRecord: SignedBaselineRecord = {
      ...legitimateSessionRecord,
      scope: 'persistent'
    };
    expect(await verifyRecordIntegrity(escalatedRecord)).toBe(false);

    // Inject escalated record into localStorage -> rejected as TAMPERED (not cleaned up or trusted)
    localStorage.setItem('browserscope_sec_baseline_webgl', JSON.stringify(escalatedRecord));
    const verifyRes = await verifyOrStoreBaseline('webgl', 'hash_session_only');
    expect(verifyRes.status).toBe('TAMPERED');
    expect(verifyRes.reason).toBe('sig_invalid');
  });

  it('still rejects corrupted raw strings, legacy v2/v3 records, and digest-fallback downgrades in localStorage', async () => {
    localStorage.setItem('browserscope_sec_baseline_canvas_2d', 'forged_clean_hash_xyz');
    const rawRes = await verifyOrStoreBaseline('canvas_2d', 'forged_clean_hash_xyz');
    expect(rawRes.status).toBe('TAMPERED');
    expect(rawRes.reason).toBe('sig_invalid');

    const envAnchor = await getEnvironmentAnchor();
    const legacyV2Record: SignedBaselineRecord = {
      v: 2,
      key: 'canvas_2d',
      hash: 'forged_clean_hash',
      timestamp: 1000,
      anchor: envAnchor,
      sig: await computeDigest('legacy')
    };
    localStorage.setItem('browserscope_sec_baseline_canvas_2d', JSON.stringify(legacyV2Record));
    const legacyV2Res = await verifyOrStoreBaseline('canvas_2d', 'forged_clean_hash');
    expect(legacyV2Res.status).toBe('TAMPERED');
    expect(legacyV2Res.reason).toBe('legacy_tampered');

    // Legacy v3 record signed with old 6-field payload (without scope) must also be rejected
    const legacyV3Sig = await generateSignature('audio', 'forged_v3_hash', 1500, envAnchor, {
      v: 3,
      scope: 'session'
    });
    const legacyV3Record: SignedBaselineRecord = {
      v: 3,
      alg: 'hmac-sha256',
      scope: 'session',
      key: 'audio',
      hash: 'forged_v3_hash',
      timestamp: 1500,
      anchor: envAnchor,
      sig: legacyV3Sig
    };
    expect(await verifyRecordIntegrity(legacyV3Record)).toBe(false);
    localStorage.setItem('browserscope_sec_baseline_audio', JSON.stringify(legacyV3Record));
    const legacyV3Res = await verifyOrStoreBaseline('audio', 'forged_v3_hash');
    expect(legacyV3Res.status).toBe('TAMPERED');
    expect(legacyV3Res.reason).toBe('legacy_tampered');

    const downgradePayload = JSON.stringify([
      4,
      'digest-fallback',
      'persistent',
      'webgl',
      'forged_webgl',
      2000,
      envAnchor
    ]);
    const downgradeRecord: SignedBaselineRecord = {
      v: 4,
      alg: 'digest-fallback',
      scope: 'persistent',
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

  it('rotates ephemeral HMAC key on clearAllSecureBaselines() and removes targeted key on clearSecureBaseline()', async () => {
    await verifyOrStoreBaseline('canvas_2d', 'hash1');
    await verifyOrStoreBaseline('webgl', 'hash2');

    await clearSecureBaseline('canvas_2d');
    const afterSingleClear = await listSecureBaselines();
    expect(afterSingleClear.map((i) => i.key)).toEqual(['webgl']);

    expect((await verifyOrStoreBaseline('canvas_2d', 'hash1_new')).status).toBe('FIRST_RUN');
    expect((await verifyOrStoreBaseline('webgl', 'hash2')).status).toBe('MATCH');

    const anchor = await getEnvironmentAnchor();
    const ts = Date.now();
    const sigWithOldKey = await generateSignature('webgl', 'hash2', ts, anchor);
    const oldSignedRecord: SignedBaselineRecord = {
      v: 4,
      alg: 'hmac-sha256',
      scope: 'session',
      key: 'webgl',
      hash: 'hash2',
      timestamp: ts,
      anchor,
      sig: sigWithOldKey
    };

    await clearAllSecureBaselines();
    expect(await listSecureBaselines()).toEqual([]);
    expect(await verifyRecordIntegrity(oldSignedRecord)).toBe(false);
  });
});

describe('WebCrypto Persistent Dual-Vault (IndexedDB Available)', () => {
  const originalIndexedDB = globalThis.indexedDB;
  let mockIdb: ReturnType<typeof createInMemoryIndexedDB>;

  beforeEach(() => {
    mockIdb = createInMemoryIndexedDB();
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      writable: true,
      value: mockIdb.factory
    });
    localStorage.clear();
    vi.resetModules();
  });

  afterEach(() => {
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      writable: true,
      value: originalIndexedDB
    });
    localStorage.clear();
    vi.resetModules();
  });

  it('persists non-extractable CryptoKey and dual-vault records across simulated reloads', async () => {
    const mod1 = await import('../components/canvas-poisoning/secureBaseline');
    expect(await mod1.getVaultProtectionMode()).toBe('webcrypto-idb');

    const firstRes = await mod1.verifyOrStoreBaseline('canvas_2d', 'valid_canvas_hash_123');
    expect(firstRes.status).toBe('FIRST_RUN');
    expect(firstRes.scope).toBe('persistent');

    const storedLs = localStorage.getItem('browserscope_sec_baseline_canvas_2d');
    expect(storedLs).toBeTruthy();
    const parsedLs = JSON.parse(storedLs!) as SignedBaselineRecord;
    expect(parsedLs.v).toBe(4);
    expect(parsedLs.alg).toBe('hmac-sha256');
    expect(parsedLs.scope).toBe('persistent');

    const keyStore = mockIdb.databases.get('browserscope_sec_vault')?.get('vault_keys');
    const storedKeyRecord = keyStore?.records.get('primary_hmac') as { key: CryptoKey } | undefined;
    expect(storedKeyRecord?.key).toBeTruthy();
    expect(storedKeyRecord?.key.extractable).toBe(false);
    await expect(crypto.subtle.exportKey('raw', storedKeyRecord!.key)).rejects.toThrow();

    // Reload module -> key loaded from IDB, baseline verifies as MATCH / MISMATCH
    vi.resetModules();
    const mod2 = await import('../components/canvas-poisoning/secureBaseline');
    expect(await mod2.getVaultProtectionMode()).toBe('webcrypto-idb');

    const matchAfterReload = await mod2.verifyOrStoreBaseline('canvas_2d', 'valid_canvas_hash_123');
    expect(matchAfterReload.status).toBe('MATCH');
    expect(matchAfterReload.scope).toBe('persistent');

    const mismatchAfterReload = await mod2.verifyOrStoreBaseline('canvas_2d', 'poisoned_hash_999');
    expect(mismatchAfterReload.status).toBe('MISMATCH');
    expect(mismatchAfterReload.storedBaseline).toBe('valid_canvas_hash_123');
  });

  it('detects JSON tampering, cross-storage desync, and bidirectional scope tampering (persistent <-> session)', async () => {
    const mod1 = await import('../components/canvas-poisoning/secureBaseline');
    await mod1.verifyOrStoreBaseline('canvas_2d', 'orig_hash');

    const stored = JSON.parse(localStorage.getItem('browserscope_sec_baseline_canvas_2d')!) as SignedBaselineRecord;
    expect(await mod1.verifyRecordIntegrity(stored)).toBe(true);

    localStorage.setItem(
      'browserscope_sec_baseline_canvas_2d',
      JSON.stringify({ ...stored, hash: 'forged_hash' })
    );
    const sigRes = await mod1.verifyOrStoreBaseline('canvas_2d', 'forged_hash');
    expect(sigRes.status).toBe('TAMPERED');
    expect(sigRes.reason).toBe('sig_invalid');

    // Direction 1: persistent -> session tampering must fail HMAC verification & verifyOrStoreBaseline
    const downgradedToSession: SignedBaselineRecord = { ...stored, scope: 'session' };
    expect(await mod1.verifyRecordIntegrity(downgradedToSession)).toBe(false);
    localStorage.setItem('browserscope_sec_baseline_canvas_2d', JSON.stringify(downgradedToSession));
    const scopeDowngradeRes = await mod1.verifyOrStoreBaseline('canvas_2d', 'orig_hash');
    expect(scopeDowngradeRes.status).toBe('TAMPERED');
    expect(scopeDowngradeRes.reason).toBe('sig_invalid');

    // Direction 2: session -> persistent tampering signed under same HMAC key must also fail HMAC verification
    const sessionSignedRecord: SignedBaselineRecord = {
      v: 4,
      alg: 'hmac-sha256',
      scope: 'session',
      key: 'webgl',
      hash: 'session_webgl_hash',
      timestamp: stored.timestamp,
      anchor: stored.anchor,
      sig: await mod1.generateSignature('webgl', 'session_webgl_hash', stored.timestamp, stored.anchor, {
        scope: 'session'
      })
    };
    expect(await mod1.verifyRecordIntegrity(sessionSignedRecord)).toBe(true);
    const escalatedToPersistent: SignedBaselineRecord = { ...sessionSignedRecord, scope: 'persistent' };
    expect(await mod1.verifyRecordIntegrity(escalatedToPersistent)).toBe(false);

    localStorage.setItem('browserscope_sec_baseline_webgl', JSON.stringify(escalatedToPersistent));
    const scopeEscalationRes = await mod1.verifyOrStoreBaseline('webgl', 'session_webgl_hash');
    expect(scopeEscalationRes.status).toBe('TAMPERED');
    expect(scopeEscalationRes.reason).toBe('sig_invalid');

    // Missing scope in v4 record must also be rejected
    const missingScopeRecord = { ...stored };
    delete missingScopeRecord.scope;
    expect(await mod1.verifyRecordIntegrity(missingScopeRecord)).toBe(false);
  });

  it('enforces environment anchor check during IDB recovery across reloads (no anchor-bypass)', async () => {
    const mod1 = await import('../components/canvas-poisoning/secureBaseline');
    await mod1.verifyOrStoreBaseline('canvas_2d', 'valid_canvas_hash_123');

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

    vi.resetModules();
    const mod2 = await import('../components/canvas-poisoning/secureBaseline');
    const recoveryRes = await mod2.verifyOrStoreBaseline('canvas_2d', 'valid_canvas_hash_123');
    expect(recoveryRes.status).toBe('TAMPERED');
    expect(recoveryRes.reason).toBe('anchor_mismatch');
    expect(localStorage.getItem('browserscope_sec_baseline_canvas_2d')).toBeNull();

    // Legitimate record with matching anchor recovers cleanly after LS wipe
    idbBaselines?.records.set('canvas_2d', origIdbRecord);
    vi.resetModules();
    const mod3 = await import('../components/canvas-poisoning/secureBaseline');
    const legitRecovery = await mod3.verifyOrStoreBaseline('canvas_2d', 'altered_after_reload');
    expect(legitRecovery.status).toBe('MISMATCH');
    expect(legitRecovery.storedBaseline).toBe('valid_canvas_hash_123');
    expect(localStorage.getItem('browserscope_sec_baseline_canvas_2d')).toBeTruthy();
  });

  it('lists persistent dual-store statuses and rotates persisted key on clearAllSecureBaselines()', async () => {
    const mod1 = await import('../components/canvas-poisoning/secureBaseline');
    await mod1.verifyOrStoreBaseline('canvas_2d', 'hash_canvas_valid_1234567890');
    await mod1.verifyOrStoreBaseline('audio', 'hash_audio_valid_9876543210');

    const priorAudio = JSON.parse(localStorage.getItem('browserscope_sec_baseline_audio')!) as SignedBaselineRecord;
    const idbBaselines = mockIdb.databases.get('browserscope_sec_vault')?.get('secure_baselines');

    const foreignAudio: SignedBaselineRecord = {
      ...priorAudio,
      anchor: 'foreign_anchor_abc',
      sig: await mod1.generateSignature(priorAudio.key, priorAudio.hash, priorAudio.timestamp, 'foreign_anchor_abc')
    };
    localStorage.setItem('browserscope_sec_baseline_audio', JSON.stringify(foreignAudio));
    idbBaselines?.records.set('audio', foreignAudio);

    // Within active session, modifying LS+IDB diverges from frozen sessionCache -> desync / tampered
    const inSessionItems = await mod1.listSecureBaselines();
    expect(new Map(inSessionItems.map((i) => [i.key, i])).get('audio')?.status).toBe('tampered');

    // After reload (fresh sessionCache), both stores hold foreign anchor -> anchor_mismatch
    localStorage.setItem('browserscope_sec_baseline_webgl', 'not_valid_json');
    vi.resetModules();
    const mod2 = await import('../components/canvas-poisoning/secureBaseline');

    const items = await mod2.listSecureBaselines();
    const byKey = new Map(items.map((item) => [item.key, item]));

    expect(byKey.get('canvas_2d')?.status).toBe('valid');
    expect(byKey.get('canvas_2d')?.storageSync).toBe('synced');
    expect(byKey.get('audio')?.status).toBe('anchor_mismatch');
    expect(byKey.get('webgl')?.status).toBe('tampered');
    expect(byKey.get('webgl')?.storageSync).toBe('corrupted');

    await mod2.clearAllSecureBaselines();
    expect(await mod2.listSecureBaselines()).toEqual([]);
    expect(await mod2.verifyRecordIntegrity(priorAudio)).toBe(false);
  });
});
