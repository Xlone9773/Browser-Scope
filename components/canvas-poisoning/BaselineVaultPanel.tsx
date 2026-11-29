// components/canvas-poisoning/BaselineVaultPanel.tsx

import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Database, RefreshCw, ShieldAlert, Trash2, AlertTriangle } from 'lucide-react';
import { useToast } from '../../hooks/useToast';
import { BaselineInspectItem, PoisoningTranslations } from './types';
import {
  clearAllSecureBaselines,
  clearSecureBaseline,
  getEnvironmentAnchor,
  getVaultProtectionMode,
  listSecureBaselines,
  VaultProtectionMode
} from './secureBaseline';

interface BaselineVaultPanelProps {
  t: PoisoningTranslations;
}

export const BaselineVaultPanel: React.FC<BaselineVaultPanelProps> = ({ t }) => {
  const toast = useToast();
  const [items, setItems] = useState<BaselineInspectItem[]>([]);
  const [anchorPrefix, setAnchorPrefix] = useState<string>('—');
  const [protectionMode, setProtectionMode] = useState<VaultProtectionMode>('webcrypto-session');
  const [loading, setLoading] = useState(true);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [confirmKey, setConfirmKey] = useState<string | null>(null);

  const refreshVault = useCallback(async () => {
    setLoading(true);
    try {
      const [list, anchor, mode] = await Promise.all([
        listSecureBaselines(),
        getEnvironmentAnchor(),
        getVaultProtectionMode()
      ]);
      setItems(list);
      setAnchorPrefix(anchor.slice(0, 16));
      setProtectionMode(mode);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshVault();
  }, [refreshVault]);

  const handleClearItem = async (key: string) => {
    await clearSecureBaseline(key);
    setConfirmKey(null);
    await refreshVault();
    toast.success((t.vault_item_cleared_toast || 'Baseline "{key}" cleared.').replace('{key}', key));
  };

  const handleClearAll = async () => {
    await clearAllSecureBaselines();
    setConfirmClearAll(false);
    setConfirmKey(null);
    await refreshVault();
    toast.success(t.vault_cleared_toast || 'All baseline records and local vault keys cleared.');
  };

  const getModeLabel = (mode: VaultProtectionMode): string => {
    switch (mode) {
      case 'webcrypto-idb':
        return t.vault_mode_webcrypto_idb || 'WebCrypto HMAC (Non-Extractable · IndexedDB)';
      case 'webcrypto-session':
        return t.vault_mode_webcrypto_session || 'WebCrypto HMAC (Session Memory Only · Non-Persistent)';
      default:
        return t.vault_mode_checksum_fallback || 'SHA-256 Digest Fallback (Local Consistency)';
    }
  };

  const getSyncLabel = (sync: BaselineInspectItem['storageSync']): string => {
    switch (sync) {
      case 'synced':
        return t.vault_sync_synced || 'Dual Synced';
      case 'ls_only':
        return t.vault_sync_ls_only || 'LocalStorage Only';
      case 'idb_only':
        return t.vault_sync_idb_only || 'IndexedDB Only';
      case 'session_only':
        return t.vault_sync_session_only || 'Session Memory Only';
      case 'desync':
        return t.vault_sync_desync || 'Desynchronized';
      default:
        return t.vault_sync_corrupted || 'Corrupted';
    }
  };

  const getStatusNode = (status: BaselineInspectItem['status']) => {
    if (status === 'valid') {
      return (
        <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium text-xs whitespace-nowrap">
          <CheckCircle2 size={13} />
          <span>{t.vault_status_valid || 'Verified'}</span>
        </span>
      );
    }
    if (status === 'anchor_mismatch') {
      return (
        <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-medium text-xs whitespace-nowrap">
          <AlertTriangle size={13} />
          <span>{t.vault_status_anchor_mismatch || 'Anchor Changed'}</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 font-medium text-xs whitespace-nowrap">
        <ShieldAlert size={13} />
        <span>{t.vault_status_tampered || 'Integrity Failed'}</span>
      </span>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 bg-white dark:bg-slate-800/90 p-4 rounded-xl border border-slate-200 dark:border-slate-700/80">
        <div className="flex items-start gap-3 min-w-0">
          <Database className="text-indigo-500 shrink-0 mt-0.5" size={20} />
          <div className="space-y-1.5 min-w-0">
            <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t.vault_title || 'Dual-Store Baseline Integrity Vault'}
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {t.vault_desc ||
                'Inspects cross-session baselines synchronized between IndexedDB and LocalStorage for accidental-tamper and consistency checks. Resetting clears stored anchors and rotates the local HMAC key.'}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              {t.vault_threat_note ||
                'Client-side scope: Detects single-store clearing, JSON corruption, and environment drift using a browser-local non-extractable HMAC key; without a server secret, it does not protect against active same-origin scripts or DevTools.'}
            </p>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums pt-0.5">
              <span>{t.vault_total_records || 'Records'}: {items.length}</span>
              <span>·</span>
              <span>{t.vault_anchor_label || 'Env Anchor'}: {anchorPrefix}...</span>
              <span>·</span>
              <span>{t.vault_mode_label || 'Integrity'}: {getModeLabel(protectionMode)}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void refreshVault()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/60 transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
            <span>{t.vault_refresh || 'Refresh'}</span>
          </button>

          {items.length > 0 && (
            confirmClearAll ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleClearAll()}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-600 text-white hover:bg-rose-700 transition-colors whitespace-nowrap shrink-0"
                >
                  {t.vault_clear_confirm || 'Confirm Clear All'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(false)}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                >
                  {t.vault_cancel || 'Cancel'}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClearAll(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/50 transition-colors whitespace-nowrap shrink-0"
              >
                <Trash2 size={13} />
                <span>{t.vault_clear_all || 'Clear All Baselines'}</span>
              </button>
            )
          )}
        </div>
      </div>

      <div className="bg-white dark:bg-slate-800/90 rounded-xl border border-slate-200 dark:border-slate-700/80 overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
            {t.vault_loading || 'Loading vault records...'}
          </div>
        ) : items.length === 0 ? (
          <div className="p-8 text-center space-y-1.5">
            <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
              {t.vault_empty || 'No baseline records are stored yet.'}
            </p>
            <p className="text-[11px] text-slate-400 dark:text-slate-500">
              {t.vault_empty_hint || 'Run Render & Audio or Media Devices diagnostics to anchor cross-session baselines.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-700/80 text-[11px] font-semibold text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-900/40">
                  <th className="py-2.5 px-4">{t.vault_col_key || 'Baseline Key'}</th>
                  <th className="py-2.5 px-4">{t.vault_col_status || 'Integrity'}</th>
                  <th className="py-2.5 px-4">{t.vault_col_sync || 'Dual-Store'}</th>
                  <th className="py-2.5 px-4">{t.vault_col_hash || 'Hash Prefix'}</th>
                  <th className="py-2.5 px-4">{t.vault_col_time || 'Recorded At'}</th>
                  <th className="py-2.5 px-4 text-right">{t.vault_col_action || 'Action'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700/60 text-xs">
                {items.map((item) => (
                  <tr key={item.key} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/60">
                    <td className="py-3 px-4 font-mono font-semibold text-slate-800 dark:text-slate-100">
                      {item.key}
                    </td>
                    <td className="py-3 px-4">{getStatusNode(item.status)}</td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {getSyncLabel(item.storageSync)}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {item.hashPrefix}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {item.timestamp ? new Date(item.timestamp).toLocaleString() : '—'}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {confirmKey === item.key ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleClearItem(item.key)}
                            className="px-2 py-1 rounded text-[11px] font-semibold bg-rose-600 text-white hover:bg-rose-700"
                          >
                            {t.vault_reset_confirm || 'Confirm'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmKey(null)}
                            className="px-2 py-1 rounded text-[11px] border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                          >
                            {t.vault_cancel || 'Cancel'}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmKey(item.key)}
                          className="px-2.5 py-1 rounded-md text-[11px] font-medium border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
                        >
                          {t.vault_reset_item || 'Reset'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
