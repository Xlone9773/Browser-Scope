// components/canvas-poisoning/types.ts

export type DiagnosticStatus = 'clean' | 'restricted' | 'poisoned';
export type ConfidenceLevel = 'high' | 'medium' | 'low';
export type DiagnosticModuleKey =
  | 'render_audio'
  | 'fonts'
  | 'geometry'
  | 'media'
  | 'hardware'
  | 'geolocation'
  | 'environment';

export type ProbeMetricValue = string | number | boolean;

export interface ProbeEvidence {
  id: string;
  module: DiagnosticModuleKey;
  label: string;
  status: DiagnosticStatus;
  confidence: ConfidenceLevel;
  critical?: boolean;
  detail: string;
  metrics?: Record<string, ProbeMetricValue>;
}

export interface DiagnosticResult {
  module: DiagnosticModuleKey;
  status: DiagnosticStatus;
  confidence: ConfidenceLevel;
  probes: ProbeEvidence[];
  logs: string[];
  baselineKeys?: string[];
  durationMs: number;
  timestamp: number;
}

export interface HookInspectionResult {
  method: string;
  hooked: boolean;
  reasons: string[];
}

export interface PixelDiffAnalysis {
  totalPixels: number;
  changedPixels: number;
  maxDelta: number;
  lsbOnlyPixels: number;
  lsbRatio: number;
  pattern: 'identical' | 'lsb_noise' | 'structural_diff';
}

export interface TimerQuantizationAnalysis {
  sampleCount: number;
  positiveDeltas: number;
  minPositiveStepMs: number;
  medianStepMs: number;
  uniqueSteps: number;
  quantizedToMs: number | null;
  suspicious: boolean;
  restricted: boolean;
}

export type BaselineScope = 'persistent' | 'session';

export interface BaselineInspectItem {
  key: string;
  timestamp: number;
  hashPrefix: string;
  sigValid: boolean;
  anchorMatches: boolean;
  storageSync: 'synced' | 'ls_only' | 'idb_only' | 'session_only' | 'desync' | 'corrupted';
  scope?: BaselineScope;
  status: 'valid' | 'tampered' | 'anchor_mismatch';
}

export interface PoisoningExportReport {
  generatedAt: string;
  appVersion: string;
  userAgent: string;
  overallStatus: DiagnosticStatus;
  shieldLevel: 'NONE' | 'PRIVACY' | 'HIGH';
  confidence: ConfidenceLevel;
  counts: {
    clean: number;
    restricted: number;
    poisoned: number;
  };
  modules: DiagnosticResult[];
  vaultRecords: BaselineInspectItem[];
}

export interface BenchmarkResult {
  concurrency: number;
  ops: number;
  speedup: number;
}

export interface PoisoningTranslations {
  title?: string;
  detect?: string;
  desc_title?: string;
  desc?: string;
  status?: string;
  status_idle?: string;
  status_running?: string;
  status_poisoned?: string;
  status_restricted?: string;
  status_clean?: string;
  status_unknown?: string;
  run_test?: string;
  testing?: string;
  waiting?: string;
  start_log?: string;
  testing_canvas?: string;
  testing_webgl?: string;
  testing_audio?: string;
  audio_poisoned?: string;
  audio_stable?: string;
  audio_hooked?: string;
  poisoned_log?: string;
  restricted_log?: string;
  clean_log?: string;
  canvas_mismatch?: string;
  canvas_stable?: string;
  webgl_mismatch?: string;
  webgl_stable?: string;
  audio_mismatch?: string;
  suspicious_base_latency?: string;
  suspicious_output_latency?: string;
  testing_viewport?: string;
  viewport_mismatch?: string;
  viewport_poisoned?: string;
  viewport_stable?: string;

  // Font translations:
  tab_render_audio?: string;
  tab_font_farbling?: string;
  font_detection_title?: string;
  font_detection_desc?: string;
  testing_fonts?: string;
  fonts_hooked?: string;
  font_farbling_detected?: string;
  font_shielding_detected?: string;
  fonts_stable?: string;
  testing_font_query?: string;
  font_query_blocked?: string;
  font_query_allowed?: string;
  run_font_test?: string;
  query_local_fonts_hooked?: string;
  query_local_fonts_unsupported?: string;
  font_widths_stable?: string;
  font_differentiation_detected?: string;

  // Geometry translations:
  tab_geometry?: string;
  geometry_detection_title?: string;
  geometry_detection_desc?: string;
  testing_geometry?: string;
  rects_hooked?: string;
  rect_farbling_detected?: string;
  geometry_stable?: string;
  run_geometry_test?: string;

  // Media translations:
  tab_media?: string;
  media_detection_title?: string;
  media_detection_desc?: string;
  testing_media?: string;
  media_hooked?: string;
  media_not_supported?: string;
  media_empty?: string;
  media_poisoned_detected?: string;
  media_stable?: string;
  run_media_test?: string;

  // Hardware translations:
  tab_hardware?: string;
  hardware_detection_title?: string;
  hardware_detection_desc?: string;
  run_hardware_test?: string;
  testing_hardware?: string;
  hardware_cores?: string;
  hardware_memory?: string;
  hardware_memory_gb?: string;
  hardware_testing_concurrency?: string;
  hardware_benchmark_result?: string;
  hardware_concurrency_suspicious?: string;
  hardware_concurrency_normal?: string;
  hardware_concurrency_hooked?: string;
  hardware_memory_suspicious?: string;
  hardware_memory_normal?: string;
  hardware_declared_specs?: string;
  hardware_workers_not_supported?: string;
  hardware_concurrency_completed?: string;
  hardware_benchmark_complete?: string;
  hardware_performance_capped?: string;
  hardware_low_memory_detected?: string;
  hardware_memory_normal_log?: string;
  hardware_unknown_spec?: string;
  hardware_thrs?: string;
  hardware_speedup_label?: string;
  hardware_ops_label?: string;
  hardware_detected_saturation?: string;
  hardware_physical_cores?: string;

  // Environment & Timing translations:
  tab_environment?: string;
  env_detection_title?: string;
  env_detection_desc?: string;
  run_env_test?: string;
  testing_environment?: string;
  env_timer_stable?: string;
  env_timer_clamped?: string;
  env_timer_hooked?: string;
  env_timezone_stable?: string;
  env_timezone_mismatch?: string;
  env_worker_parity_stable?: string;
  env_worker_parity_mismatch?: string;
  env_worker_csp_restricted?: string;
  env_client_hints_stable?: string;
  env_client_hints_mismatch?: string;
  env_stable?: string;

  // All tab translations
  tab_all?: string;
  all_detection_title?: string;
  all_detection_desc?: string;
  run_all_tests?: string;
  testing_all_steps?: string;
  all_test_summary_title?: string;

  // Common UI / logs / filters
  audio_unsupported?: string;
  media_error?: string;
  media_found_count?: string;
  status_clean_env?: string;
  shield_medium?: string;
  shield_high?: string;
  shield_restricted?: string;
  currently_scanning?: string;
  diagnostic_core_logs?: string;
  diagnostic_outcome?: string;
  poisoned_count_msg?: string;
  summary_counts_msg?: string;
  level_label?: string;
  logs_label?: string;
  copied_label?: string;
  copy_label?: string;
  filter_placeholder?: string;
  clear_label?: string;
  no_matching_logs?: string;
  inspect_logs_title?: string;
  inspect_logs_desc?: string;
  status_pending?: string;
  font_jitter_log?: string;
  widths_measured_log?: string;
  system_fonts_log?: string;
  geometry_jitter_log?: string;
  getBoundingClientRect_stable?: string;
  getClientRects_mismatch?: string;
  getClientRects_stable?: string;
  media_runs_log?: string;
  media_initial_query_log?: string;
  media_run_count_changed?: string;
  media_run_device_changed?: string;
  media_stable_reading?: string;
  media_persistent_mismatch?: string;
  media_persistent_info_changed?: string;
  media_persistent_saved?: string;
  media_persistent_match?: string;
  media_persistent_no_baseline?: string;
  label_2d_canvas?: string;
  label_webgl?: string;
  label_webgl2?: string;

  // Geolocation translations
  tab_geolocation?: string;
  geolocation_detection_title?: string;
  geolocation_detection_desc?: string;
  run_geolocation_test?: string;
  testing_geolocation?: string;
  geo_not_supported?: string;
  geo_own_property?: string;
  geo_hooked?: string;
  geo_proto_missing?: string;
  geo_permission_denied?: string;
  geo_permission_prompt_skipped?: string;
  geo_insufficient_samples?: string;
  geo_sample_summary?: string;
  geo_noise_detected?: string;
  geo_positions_stable?: string;
  geo_accuracy_static?: string;
  geo_stable?: string;

  // Cross-session / fixed-seed / CSP keys
  canvas_persistent_mismatch?: string;
  canvas_persistent_match?: string;
  canvas_persistent_saved?: string;
  webgl_persistent_mismatch?: string;
  webgl_persistent_match?: string;
  webgl_persistent_saved?: string;
  audio_persistent_mismatch?: string;
  audio_persistent_match?: string;
  audio_persistent_saved?: string;
  csp_block_detected?: string;

  // Baseline Anti-Tamper & Vault Manager Keys
  baseline_tamper_detected?: string;
  baseline_cross_storage_mismatch?: string;
  baseline_anchor_mismatch?: string;
  baseline_secure_saved?: string;
  baseline_session_only_saved?: string;
  baseline_secure_verified?: string;
  vault_button?: string;
  vault_title?: string;
  vault_desc?: string;
  vault_empty?: string;
  vault_total_records?: string;
  vault_anchor_label?: string;
  vault_sync_synced?: string;
  vault_sync_ls_only?: string;
  vault_sync_idb_only?: string;
  vault_sync_session_only?: string;
  vault_sync_desync?: string;
  vault_sync_corrupted?: string;
  vault_status_valid?: string;
  vault_status_tampered?: string;
  vault_status_anchor_mismatch?: string;
  vault_reset_item?: string;
  vault_reset_confirm?: string;
  vault_clear_all?: string;
  vault_clear_confirm?: string;
  vault_cancel?: string;
  vault_cleared_toast?: string;
  vault_item_cleared_toast?: string;
  vault_col_key?: string;
  vault_col_status?: string;
  vault_col_sync?: string;
  vault_col_hash?: string;
  vault_col_time?: string;
  vault_col_action?: string;
  vault_refresh?: string;
  vault_loading?: string;
  vault_mode_label?: string;
  vault_mode_webcrypto_idb?: string;
  vault_mode_webcrypto_session?: string;
  vault_mode_checksum_fallback?: string;
  vault_threat_note?: string;
  vault_empty_hint?: string;

  // Evidence Matrix & Export Keys
  confidence_label?: string;
  confidence_high?: string;
  confidence_medium?: string;
  confidence_low?: string;
  evidence_matrix_title?: string;
  evidence_filter_all?: string;
  evidence_filter_poisoned?: string;
  evidence_filter_restricted?: string;
  evidence_filter_clean?: string;
  evidence_col_probe?: string;
  evidence_col_state?: string;
  evidence_col_confidence?: string;
  evidence_col_metric?: string;
  evidence_empty_filter?: string;
  probe_details_title?: string;
  probe_metrics_title?: string;
  export_json?: string;
  export_text?: string;
  copy_summary?: string;
  export_success_toast?: string;
  copy_summary_toast?: string;
  canvas_lsb_noise_detected?: string;
  canvas_api_desync_detected?: string;
  canvas_offscreen_mismatch?: string;
  canvas_hook_detected?: string;
  webgl_hook_detected?: string;
  probe_viewport_label?: string;
  probe_canvas_hook_label?: string;
  probe_canvas_pixel_label?: string;
  probe_canvas_offscreen_label?: string;
  probe_canvas_baseline_label?: string;
  probe_webgl_label?: string;
  probe_audio_hook_label?: string;
  probe_audio_render_label?: string;
  probe_fonts_hook_label?: string;
  probe_fonts_local_label?: string;
  probe_fonts_jitter_label?: string;
  probe_fonts_shield_label?: string;
  probe_geometry_hook_label?: string;
  probe_geometry_rect_label?: string;
  probe_media_access_label?: string;
  probe_media_hook_label?: string;
  probe_media_stability_label?: string;
  probe_media_baseline_label?: string;
  probe_hw_hook_label?: string;
  probe_hw_worker_parity_label?: string;
  probe_hw_scaling_label?: string;
  probe_geo_support_label?: string;
  probe_geo_hook_label?: string;
  probe_geo_drift_label?: string;
  probe_env_timer_label?: string;
  probe_env_timezone_label?: string;
  probe_env_ua_screen_label?: string;
  probe_env_worker_parity_label?: string;
}

export interface ExtendedWindow {
  AudioContext?: typeof AudioContext;
  OfflineAudioContext?: typeof OfflineAudioContext;
  AudioBuffer?: typeof AudioBuffer;
  AnalyserNode?: typeof AnalyserNode;
  webkitAudioContext?: typeof AudioContext;
  webkitOfflineAudioContext?: typeof OfflineAudioContext;
}
