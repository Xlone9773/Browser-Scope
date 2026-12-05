import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
    Globe,
    RefreshCw,
    Activity,
    Zap,
    Info,
    AlertCircle,
    Wifi,
    Copy,
    Check,
    Shield,
    ShieldAlert,
    ShieldCheck,
    Server,
    Radio,
    Download,
    FileText,
    Play,
} from 'lucide-react';
import { Select } from './ui/Select';
import { Button } from './ui/Button';
import { Modal } from './ui/Modal';
import { Translation } from '../utils/i18n/types';
import { generateFilenameTimestamp } from '../utils/formatters';
import {
    fetchIpInfoFromSource,
    detectIpv6,
    runWebRTCScan,
    detectDns,
    detectProtocols,
    probeUrlConnectivity,
    probeCdnEndpoint,
    IpInfo,
    Ipv6CheckResult,
    WebRTCCandidate,
    DnsInfo,
    ProtocolSupportResult,
    ConnectivityResult,
    CDNStatus,
    TransportOrigin,
} from '../services/detectors/networkDiagnostics';
import {
    buildDiagnosticReportPayload,
    correlateNetworkPrivacy,
    formatDiagnosticReportText,
    PrivacyFinding,
} from '../services/detectors/networkPrivacyCorrelator';

interface NetworkToolsModalProps {
    onClose: () => void;
    t: Translation;
    enableUdp?: boolean;
}

const IPV4_SOURCES = [
    { id: 'ippure', label: 'my.ippure.com (Detailed)' },
    { id: 'ipwhois', label: 'ipwho.is (Detailed)' },
    { id: 'ipapi', label: 'ipapi.co (Detailed)' },
    { id: 'cloudflare', label: 'Cloudflare (Simple)' },
    { id: 'ipify', label: 'ipify (Simple)' },
];

const IPV6_SOURCES = [
    { id: 'ipify', label: 'ipify (Global)' },
    { id: 'seeip', label: 'seeip.org' },
    { id: 'icanhazip', label: 'icanhazip' },
];

const INITIAL_CDNS: CDNStatus[] = [
    { name: 'Tailwind CSS', url: 'https://cdn.tailwindcss.com', status: 'idle' },
    { name: 'Lucide Icons', url: 'https://esm.sh/lucide-react@0.561.0', status: 'idle' },
    { name: 'React', url: 'https://esm.sh/react@19.2.8', status: 'idle' },
    { name: 'FingerprintJS', url: 'https://esm.sh/@fingerprintjs/fingerprintjs@4.5.1', status: 'idle' },
];

export const NetworkToolsModal: React.FC<NetworkToolsModalProps> = ({
    onClose,
    t,
    enableUdp = false,
}) => {
    const networkT = t.settings.network;

    // Lifecycle refs for AbortControllers and clipboard feedback timers
    const controllersRef = useRef<Map<string, AbortController>>(new Map());
    const timersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());

    // IPv4 State
    const [ipInfo, setIpInfo] = useState<IpInfo | null>(null);
    const [loadingIp, setLoadingIp] = useState(false);
    const [activeIpv4Source, setActiveIpv4Source] = useState(
        () => localStorage.getItem('ipv4_source') || 'ippure'
    );
    const [ipv4Copied, setIpv4Copied] = useState(false);

    // IPv6 State
    const [ipv6Result, setIpv6Result] = useState<Ipv6CheckResult | null>(null);
    const [checkingIpv6, setCheckingIpv6] = useState(false);
    const [activeIpv6Source, setActiveIpv6Source] = useState(
        () => localStorage.getItem('ipv6_source') || 'ipify'
    );
    const [ipv6Copied, setIpv6Copied] = useState(false);

    // Connectivity State
    const [testUrl, setTestUrl] = useState('');
    const [testResult, setTestResult] = useState<ConnectivityResult | null>(null);
    const [testingConn, setTestingConn] = useState(false);

    // WebRTC State
    const [webrtcCandidates, setWebrtcCandidates] = useState<WebRTCCandidate[]>([]);
    const [webrtcExecuted, setWebrtcExecuted] = useState(false);
    const [scanningWebrtc, setScanningWebrtc] = useState(false);

    // DNS State
    const [dnsInfo, setDnsInfo] = useState<DnsInfo | null>(null);
    const [checkingDns, setCheckingDns] = useState(false);
    const [dnsError, setDnsError] = useState<string | null>(null);

    // Protocol Support State
    const [protocols, setProtocols] = useState<ProtocolSupportResult | null>(null);
    const [checkingProto, setCheckingProto] = useState(false);

    // CDN State
    const [cdns, setCdns] = useState<CDNStatus[]>(INITIAL_CDNS);

    // Full Suite & Report Export State
    const [runningAll, setRunningAll] = useState(false);
    const [reportCopied, setReportCopied] = useState(false);

    useEffect(() => {
        localStorage.setItem('ipv4_source', activeIpv4Source);
    }, [activeIpv4Source]);

    useEffect(() => {
        localStorage.setItem('ipv6_source', activeIpv6Source);
    }, [activeIpv6Source]);

    useEffect(() => {
        const controllers = controllersRef.current;
        const timers = timersRef.current;
        return () => {
            controllers.forEach((ctrl) => ctrl.abort());
            controllers.clear();
            timers.forEach((timerId) => clearTimeout(timerId));
            timers.clear();
        };
    }, []);

    const getTaskSignal = useCallback((taskKey: string): AbortSignal => {
        const existing = controllersRef.current.get(taskKey);
        if (existing) existing.abort();
        const next = new AbortController();
        controllersRef.current.set(taskKey, next);
        return next.signal;
    }, []);

    const scheduleFlagReset = useCallback((setter: (val: boolean) => void) => {
        setter(true);
        const timerId = setTimeout(() => {
            timersRef.current.delete(timerId);
            setter(false);
        }, 2000);
        timersRef.current.add(timerId);
    }, []);

    const copyTextSafely = useCallback(
        async (text: string, setter: (val: boolean) => void) => {
            try {
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    await navigator.clipboard.writeText(text);
                } else {
                    const ta = document.createElement('textarea');
                    ta.value = text;
                    ta.style.position = 'fixed';
                    ta.style.opacity = '0';
                    document.body.appendChild(ta);
                    ta.select();
                    document.execCommand('copy');
                    document.body.removeChild(ta);
                }
                scheduleFlagReset(setter);
            } catch {
                // Ignore clipboard denial in restricted iframe contexts
            }
        },
        [scheduleFlagReset]
    );

    const handleFetchIp = useCallback(async () => {
        const signal = getTaskSignal('ipv4');
        setLoadingIp(true);
        setIpInfo(null);
        const data = await fetchIpInfoFromSource(activeIpv4Source, enableUdp, signal);
        if (signal.aborted || data.error === 'ABORTED') return;
        setIpInfo(data);
        setLoadingIp(false);
    }, [activeIpv4Source, enableUdp, getTaskSignal]);

    const handleCheckIpv6 = useCallback(async () => {
        const signal = getTaskSignal('ipv6');
        setCheckingIpv6(true);
        setIpv6Result(null);
        const res = await detectIpv6(activeIpv6Source, false, signal);
        if (signal.aborted || res.status === 'aborted') return;
        setIpv6Result(res);
        setCheckingIpv6(false);
    }, [activeIpv6Source, getTaskSignal]);

    const handleWebRTC = useCallback(async () => {
        const signal = getTaskSignal('webrtc');
        setScanningWebrtc(true);
        setWebrtcCandidates([]);
        setWebrtcExecuted(false);
        await runWebRTCScan(
            (candidate) => {
                if (signal.aborted) return;
                setWebrtcCandidates((prev) => {
                    if (prev.some((x) => x.id === candidate.id)) return prev;
                    return [...prev, candidate];
                });
            },
            { signal }
        );
        if (signal.aborted) return;
        setWebrtcExecuted(true);
        setScanningWebrtc(false);
    }, [getTaskSignal]);

    const handleDnsCheck = useCallback(async () => {
        const signal = getTaskSignal('dns');
        setCheckingDns(true);
        setDnsInfo(null);
        setDnsError(null);
        try {
            const info = await detectDns(false, signal);
            if (signal.aborted) return;
            if (info) {
                setDnsInfo(info);
            } else {
                setDnsError(networkT.diagnostics.dns.error);
            }
        } catch {
            if (signal.aborted) return;
            setDnsError(networkT.diagnostics.dns.error);
        } finally {
            if (!signal.aborted) {
                setCheckingDns(false);
            }
        }
    }, [getTaskSignal, networkT.diagnostics.dns.error]);

    const handleProtoCheck = useCallback(async () => {
        const signal = getTaskSignal('proto');
        setCheckingProto(true);
        setProtocols(null);
        const res = await detectProtocols(signal);
        if (signal.aborted) return;
        setProtocols(res);
        setCheckingProto(false);
    }, [getTaskSignal]);

    const checkCDN = useCallback(
        async (index: number) => {
            const target = INITIAL_CDNS[index];
            if (!target) return;
            const signal = getTaskSignal(`cdn-${index}`);

            setCdns((prev) =>
                prev.map((item, idx) =>
                    idx === index ? { ...item, status: 'loading', error: undefined } : item
                )
            );

            const probe = await probeCdnEndpoint(target.url, enableUdp, signal);
            if (signal.aborted || probe.error === 'ABORTED') return;

            setCdns((prev) =>
                prev.map((item, idx) =>
                    idx === index
                        ? {
                              ...item,
                              status: probe.ok ? 'success' : 'error',
                              latency: probe.latency,
                              httpCode: probe.httpCode,
                              origin: probe.origin,
                              error: probe.error,
                          }
                        : item
                )
            );
        },
        [enableUdp, getTaskSignal]
    );

    const checkAllCDNs = useCallback(async () => {
        await Promise.allSettled(INITIAL_CDNS.map((_, idx) => checkCDN(idx)));
    }, [checkCDN]);

    const runConnectivityTest = useCallback(async () => {
        if (!testUrl.trim()) return;
        const signal = getTaskSignal('conn');
        setTestingConn(true);
        setTestResult(null);

        const res = await probeUrlConnectivity(testUrl, enableUdp, signal);
        if (signal.aborted || res.error === 'ABORTED') return;
        setTestResult(res);
        setTestingConn(false);
    }, [enableUdp, getTaskSignal, testUrl]);

    const handleRunAll = useCallback(async () => {
        setRunningAll(true);
        await Promise.allSettled([
            handleFetchIp(),
            handleCheckIpv6(),
            handleWebRTC(),
            handleDnsCheck(),
            handleProtoCheck(),
            checkAllCDNs(),
        ]);
        setRunningAll(false);
    }, [
        checkAllCDNs,
        handleCheckIpv6,
        handleDnsCheck,
        handleFetchIp,
        handleProtoCheck,
        handleWebRTC,
    ]);

    const correlation = useMemo(
        () =>
            correlateNetworkPrivacy({
                ipv4: ipInfo,
                ipv6Result,
                webrtcCandidates,
                webrtcExecuted,
                dnsInfo,
                dnsError,
            }),
        [dnsError, dnsInfo, ipInfo, ipv6Result, webrtcCandidates, webrtcExecuted]
    );

    const hasAnyResult = Boolean(
        ipInfo ||
            ipv6Result ||
            webrtcExecuted ||
            webrtcCandidates.length > 0 ||
            dnsInfo ||
            dnsError ||
            protocols ||
            testResult ||
            cdns.some((c) => c.status !== 'idle')
    );

    const buildReportInput = useCallback(
        () => ({
            generatedAt: new Date().toISOString(),
            ipv4: ipInfo,
            ipv4Source: activeIpv4Source,
            ipv6: ipv6Result,
            ipv6Source: activeIpv6Source,
            webrtcCandidates,
            webrtcExecuted,
            dnsInfo,
            dnsError,
            protocols,
            connectivityUrl: testUrl,
            connectivityResult: testResult,
            cdns,
            correlation,
        }),
        [
            activeIpv4Source,
            activeIpv6Source,
            cdns,
            correlation,
            dnsError,
            dnsInfo,
            ipInfo,
            ipv6Result,
            protocols,
            testResult,
            testUrl,
            webrtcCandidates,
            webrtcExecuted,
        ]
    );

    const handleExportJson = () => {
        const payload = buildDiagnosticReportPayload(buildReportInput());
        const blob = new Blob([JSON.stringify(payload, null, 2)], {
            type: 'application/json;charset=utf-8',
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `network-diagnostics-${generateFilenameTimestamp()}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    };

    const handleCopyTextReport = () => {
        const text = formatDiagnosticReportText(buildReportInput());
        void copyTextSafely(text, setReportCopied);
    };

    const originLabel = (origin?: TransportOrigin): string => {
        if (!origin) return networkT.origin.direct;
        return networkT.origin[origin] || origin;
    };

    const formatFindingText = (finding: PrivacyFinding): string => {
        const base = networkT.privacySummary.findings[finding.code];
        if (!finding.details) return base;
        if (finding.code === 'webrtc_ip_mismatch' && finding.details.leakedIps) {
            return `${base}: ${finding.details.leakedIps}`;
        }
        if (finding.code === 'dns_geo_mismatch' && finding.details.dnsGeo) {
            return `${base} (${finding.details.dnsGeo} vs ${finding.details.ipCountry || '?'})`;
        }
        if (finding.code === 'webrtc_lan_exposed' && finding.details.lanIps) {
            return `${base}: ${finding.details.lanIps}`;
        }
        return base;
    };

    const renderIpDetailCell = (
        label: string,
        value: string | number | undefined | null | boolean,
        valueClass = 'text-slate-800 dark:text-slate-200',
        colSpan = ''
    ) => {
        if (value === undefined || value === null || value === '') return null;
        const displayValue =
            typeof value === 'boolean' ? (value ? networkT.ip.yes : networkT.ip.no) : value;

        return (
            <div className={`py-2.5 px-3 border-b border-slate-100 dark:border-slate-800/80 ${colSpan}`}>
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    {label}
                </div>
                <div className={`mt-0.5 text-sm font-medium break-words ${valueClass}`}>
                    {displayValue}
                </div>
            </div>
        );
    };

    const renderProtocolStatusLabel = (
        entry: ProtocolSupportResult['h2']
    ): { text: string; colorClass: string } => {
        const statusText = networkT.diagnostics.proto.status[entry.status];
        const withRaw =
            entry.status === 'supported' && entry.rawProtocol
                ? `${statusText} (${entry.rawProtocol})`
                : statusText;

        if (entry.status === 'supported') {
            return { text: withRaw, colorClass: 'text-emerald-600 dark:text-emerald-400' };
        }
        if (entry.status === 'unverified_timing') {
            return { text: withRaw, colorClass: 'text-amber-600 dark:text-amber-400' };
        }
        if (entry.status === 'error') {
            return { text: withRaw, colorClass: 'text-red-600 dark:text-red-400' };
        }
        return { text: withRaw, colorClass: 'text-slate-500 dark:text-slate-400' };
    };

    const correlationStyles = {
        idle: 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 text-slate-600 dark:text-slate-300',
        aligned:
            'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/60 dark:bg-emerald-950/25 text-emerald-800 dark:text-emerald-300',
        leak_warning:
            'border-red-200 dark:border-red-800/70 bg-red-50/60 dark:bg-red-950/25 text-red-800 dark:text-red-300',
        partial:
            'border-amber-200 dark:border-amber-800/70 bg-amber-50/60 dark:bg-amber-950/25 text-amber-800 dark:text-amber-300',
    }[correlation.overall];

    const correlationHeadline = networkT.privacySummary[correlation.overall];

    return (
        <Modal
            onClose={onClose}
            title={t.settings.nav.network}
            icon={<Wifi size={22} className="text-indigo-500" />}
            size="4xl"
            fullHeight
        >
            <div className="max-w-5xl mx-auto space-y-6">
                {/* Workbench Action Toolbar */}
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
                    <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span>{networkT.toolbar.clientDirectNote}</span>
                        {enableUdp && (
                            <>
                                <span aria-hidden="true">·</span>
                                <span className="text-indigo-600 dark:text-indigo-400 font-medium">
                                    {networkT.toolbar.proxyFallbackActive}
                                </span>
                            </>
                        )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <Button
                            onClick={handleRunAll}
                            isLoading={runningAll}
                            variant="primary"
                            size="sm"
                            leftIcon={<Play size={14} />}
                            className="whitespace-nowrap shrink-0"
                        >
                            {runningAll ? networkT.toolbar.runningAll : networkT.toolbar.runAll}
                        </Button>
                        <Button
                            onClick={handleExportJson}
                            disabled={!hasAnyResult}
                            variant="secondary"
                            size="sm"
                            leftIcon={<Download size={14} />}
                            className="whitespace-nowrap shrink-0"
                        >
                            {networkT.toolbar.exportJson}
                        </Button>
                        <Button
                            onClick={handleCopyTextReport}
                            disabled={!hasAnyResult}
                            variant="secondary"
                            size="sm"
                            leftIcon={reportCopied ? <Check size={14} className="text-emerald-500" /> : <FileText size={14} />}
                            className="whitespace-nowrap shrink-0"
                        >
                            {reportCopied ? networkT.toolbar.copiedReport : networkT.toolbar.exportText}
                        </Button>
                    </div>
                </div>

                {/* Cross-Dimensional Privacy Correlation Banner */}
                <section
                    aria-label={networkT.privacySummary.title}
                    className={`rounded-xl border p-4 transition-colors ${correlationStyles}`}
                >
                    <div className="flex items-start gap-3">
                        <div className="mt-0.5 shrink-0">
                            {correlation.overall === 'aligned' ? (
                                <ShieldCheck size={18} />
                            ) : correlation.overall === 'leak_warning' ? (
                                <ShieldAlert size={18} />
                            ) : (
                                <Shield size={18} />
                            )}
                        </div>
                        <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm font-semibold">
                                <span>{networkT.privacySummary.title}</span>
                                <span aria-hidden="true">·</span>
                                <span>{correlationHeadline}</span>
                            </div>
                            {correlation.findings.length > 0 && (
                                <ul className="space-y-1 text-xs opacity-90">
                                    {correlation.findings.map((finding, idx) => (
                                        <li key={`${finding.code}-${idx}`} className="font-mono tabular-nums break-words">
                                            • {formatFindingText(finding)}
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                    </div>
                </section>

                {/* IP Configuration Panel (Single Elevation) */}
                <section className="bg-white dark:bg-slate-900/50 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                    <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                        <div className="flex items-center gap-2.5">
                            <Globe size={18} className="text-indigo-500" />
                            <h3 className="font-semibold text-slate-800 dark:text-slate-100">
                                {networkT.ip.title}
                            </h3>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-3 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
                        {/* IPv4 Block */}
                        <div className="lg:col-span-2 p-5 md:p-6 space-y-5">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                                    <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                                        {networkT.ip.ipv4}
                                    </span>
                                    {ipInfo && !ipInfo.error && (
                                        <>
                                            <span aria-hidden="true">·</span>
                                            <span>{originLabel(ipInfo.origin)}</span>
                                        </>
                                    )}
                                </div>
                                <div className="flex items-center gap-2">
                                    <Select
                                        value={activeIpv4Source}
                                        options={IPV4_SOURCES}
                                        onChange={(val) => setActiveIpv4Source(val as string)}
                                        size="sm"
                                        fullWidth={false}
                                        className="w-[190px]"
                                        ariaLabel={networkT.ip.ipv4}
                                    />
                                    <Button
                                        onClick={handleFetchIp}
                                        isLoading={loadingIp}
                                        variant="secondary"
                                        size="sm"
                                        leftIcon={<RefreshCw size={14} />}
                                        className="whitespace-nowrap shrink-0"
                                    >
                                        {networkT.ip.fetch}
                                    </Button>
                                </div>
                            </div>

                            {ipInfo?.error && (
                                <div className="text-sm text-red-600 dark:text-red-400 flex items-center gap-2 border border-red-200 dark:border-red-900/50 bg-red-50/50 dark:bg-red-950/20 p-3 rounded-lg">
                                    <AlertCircle size={16} className="shrink-0" />
                                    <span>{ipInfo.error}</span>
                                </div>
                            )}

                            {!ipInfo && !loadingIp && (
                                <div className="pt-2 border-t border-dashed border-slate-200 dark:border-slate-800 flex items-center gap-2 text-slate-400 text-xs">
                                    <Info size={14} className="shrink-0" />
                                    <span>{networkT.ip.pending_v4}</span>
                                </div>
                            )}

                            {ipInfo && !ipInfo.error && (
                                <div className="space-y-4">
                                    <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
                                        <div className="font-mono tabular-nums text-2xl md:text-4xl font-bold text-slate-900 dark:text-white tracking-tight break-all">
                                            {ipInfo.ip}
                                        </div>
                                        <button
                                            type="button"
                                            aria-label={networkT.ip.copy_ipv4_aria}
                                            onClick={() => copyTextSafely(ipInfo.ip || '', setIpv4Copied)}
                                            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors shrink-0"
                                        >
                                            {ipv4Copied ? (
                                                <Check size={18} className="text-emerald-500" />
                                            ) : (
                                                <Copy size={18} />
                                            )}
                                        </button>
                                    </div>

                                    <div className="grid grid-cols-2 md:grid-cols-4 border-t border-slate-100 dark:border-slate-800">
                                        {renderIpDetailCell(
                                            networkT.ip.detail_location,
                                            [ipInfo.city, ipInfo.region, ipInfo.countryCode || ipInfo.country]
                                                .filter(Boolean)
                                                .join(', '),
                                            'text-slate-800 dark:text-slate-200',
                                            'col-span-2'
                                        )}
                                        {renderIpDetailCell(
                                            networkT.ip.detail_isp,
                                            ipInfo.isp,
                                            'text-slate-800 dark:text-slate-200',
                                            'col-span-2'
                                        )}
                                        {renderIpDetailCell(
                                            networkT.ip.detail_asn,
                                            ipInfo.asn ? `AS${ipInfo.asn}` : undefined,
                                            'font-mono tabular-nums text-slate-800 dark:text-slate-200'
                                        )}
                                        {renderIpDetailCell(
                                            networkT.ip.detail_timezone,
                                            ipInfo.timezone,
                                            'font-mono text-xs text-slate-800 dark:text-slate-200'
                                        )}
                                        {renderIpDetailCell(
                                            networkT.ip.detail_zip,
                                            ipInfo.postalCode,
                                            'font-mono tabular-nums text-slate-800 dark:text-slate-200'
                                        )}
                                        {renderIpDetailCell(
                                            networkT.ip.detail_fraud,
                                            ipInfo.fraudScore,
                                            ipInfo.fraudScore !== undefined
                                                ? ipInfo.fraudScore > 50
                                                    ? 'font-mono tabular-nums text-red-600 dark:text-red-400 font-semibold'
                                                    : 'font-mono tabular-nums text-emerald-600 dark:text-emerald-400 font-semibold'
                                                : undefined
                                        )}
                                        {renderIpDetailCell(
                                            networkT.ip.detail_residential,
                                            ipInfo.isResidential,
                                            ipInfo.isResidential
                                                ? 'text-emerald-600 dark:text-emerald-400'
                                                : 'text-slate-500 dark:text-slate-400'
                                        )}
                                        {renderIpDetailCell(networkT.ip.detail_broadcast, ipInfo.isBroadcast)}
                                        {renderIpDetailCell(
                                            networkT.ip.detail_ua,
                                            ipInfo.userAgent,
                                            'text-xs text-slate-500 dark:text-slate-400 line-clamp-2',
                                            'col-span-2 md:col-span-4'
                                        )}
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* IPv6 Block (Client Direct Only) */}
                        <div className="p-5 md:p-6 space-y-4">
                            <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                                    <span className="font-semibold text-purple-600 dark:text-purple-400">
                                        {networkT.ip.ipv6}
                                    </span>
                                    <span aria-hidden="true">·</span>
                                    <span>{networkT.origin.clientOnly}</span>
                                </div>
                                <Button
                                    onClick={handleCheckIpv6}
                                    isLoading={checkingIpv6}
                                    variant="secondary"
                                    size="sm"
                                    leftIcon={<Zap size={14} />}
                                    className="whitespace-nowrap shrink-0"
                                >
                                    {networkT.ip.check_v6}
                                </Button>
                            </div>

                            <Select
                                value={activeIpv6Source}
                                options={IPV6_SOURCES}
                                onChange={(val) => setActiveIpv6Source(val as string)}
                                size="sm"
                                fullWidth={true}
                                ariaLabel={networkT.ip.ipv6}
                            />

                            {ipv6Result?.status === 'supported' && ipv6Result.ip ? (
                                <div className="pt-2 space-y-2 border-t border-slate-100 dark:border-slate-800">
                                    <div className="flex justify-between items-start gap-2">
                                        <div className="font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-white break-all leading-snug">
                                            {ipv6Result.ip}
                                        </div>
                                        <button
                                            type="button"
                                            aria-label={networkT.ip.copy_ipv6_aria}
                                            onClick={() => copyTextSafely(ipv6Result.ip || '', setIpv6Copied)}
                                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-purple-600 dark:hover:text-purple-400 transition-colors shrink-0"
                                        >
                                            {ipv6Copied ? (
                                                <Check size={15} className="text-emerald-500" />
                                            ) : (
                                                <Copy size={15} />
                                            )}
                                        </button>
                                    </div>
                                    <div className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                                        {networkT.ip.success_v6}
                                    </div>
                                </div>
                            ) : ipv6Result?.status === 'unsupported' ? (
                                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1">
                                    <div className="text-sm font-medium text-slate-600 dark:text-slate-300">
                                        {networkT.ip.fail_v6}
                                    </div>
                                    {ipv6Result.error && (
                                        <div className="text-xs text-slate-400 font-mono break-words">
                                            {ipv6Result.error}
                                        </div>
                                    )}
                                </div>
                            ) : (
                                <div className="pt-2 border-t border-dashed border-slate-200 dark:border-slate-800 flex items-center gap-2 text-slate-400 text-xs">
                                    <Info size={14} className="shrink-0" />
                                    <span>{networkT.ip.pending_v6}</span>
                                </div>
                            )}
                        </div>
                    </div>
                </section>

                {/* Diagnostics & Utilities Grid */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
                    {/* Advanced Diagnostics Panel */}
                    <section className="bg-white dark:bg-slate-900/50 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2.5">
                            <Server size={18} className="text-indigo-500" />
                            <h3 className="font-semibold text-slate-800 dark:text-slate-100">
                                {networkT.diagnostics.title}
                            </h3>
                        </div>

                        <div className="divide-y divide-slate-200 dark:divide-slate-800">
                            {/* WebRTC Leak Scan */}
                            <div className="p-5 space-y-3">
                                <div className="flex items-start justify-between gap-3">
                                    <div className="space-y-0.5">
                                        <div className="flex items-center gap-2">
                                            <Radio size={15} className="text-blue-500 shrink-0" />
                                            <h4 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                                                {networkT.diagnostics.webrtc.title}
                                            </h4>
                                        </div>
                                        <div className="text-xs text-slate-500 dark:text-slate-400">
                                            {networkT.diagnostics.webrtc.stunMeta}
                                        </div>
                                    </div>
                                    <Button
                                        onClick={handleWebRTC}
                                        isLoading={scanningWebrtc}
                                        variant="secondary"
                                        size="xs"
                                        className="whitespace-nowrap shrink-0"
                                    >
                                        {networkT.diagnostics.webrtc.btn}
                                    </Button>
                                </div>

                                {webrtcCandidates.length > 0 ? (
                                    <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                                        <table className="w-full text-left text-xs">
                                            <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                                                <tr>
                                                    <th className="px-3 py-2 font-medium">
                                                        {networkT.diagnostics.webrtc.columns.category}
                                                    </th>
                                                    <th className="px-3 py-2 font-medium">
                                                        {networkT.diagnostics.webrtc.columns.type}
                                                    </th>
                                                    <th className="px-3 py-2 font-medium">
                                                        {networkT.diagnostics.webrtc.columns.proto}
                                                    </th>
                                                    <th className="px-3 py-2 font-medium">
                                                        {networkT.diagnostics.webrtc.columns.ip}
                                                    </th>
                                                    <th className="px-3 py-2 font-medium text-right">
                                                        {networkT.diagnostics.webrtc.columns.port}
                                                    </th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                                {webrtcCandidates.map((c) => {
                                                    const isPublicLeak =
                                                        correlation.leakedPublicIps.includes(c.ip);
                                                    const scopeColor =
                                                        isPublicLeak
                                                            ? 'text-red-600 dark:text-red-400 font-semibold'
                                                            : c.category === 'public_v4' || c.category === 'public_v6'
                                                              ? 'text-amber-600 dark:text-amber-400 font-medium'
                                                              : c.category === 'mdns'
                                                                ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                                                                : 'text-slate-600 dark:text-slate-300';

                                                    return (
                                                        <tr
                                                            key={c.id}
                                                            className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                                                        >
                                                            <td className={`px-3 py-2 whitespace-nowrap ${scopeColor}`}>
                                                                {networkT.diagnostics.webrtc.categories[c.category]}
                                                            </td>
                                                            <td className="px-3 py-2 font-mono uppercase text-slate-600 dark:text-slate-300">
                                                                {c.type}
                                                            </td>
                                                            <td className="px-3 py-2 font-mono uppercase text-slate-500 dark:text-slate-400">
                                                                {c.protocol}
                                                            </td>
                                                            <td className="px-3 py-2 font-mono tabular-nums text-slate-800 dark:text-slate-200 break-all">
                                                                {c.ip}
                                                            </td>
                                                            <td className="px-3 py-2 font-mono tabular-nums text-right text-slate-500 dark:text-slate-400">
                                                                {c.port}
                                                            </td>
                                                        </tr>
                                                    );
                                                })}
                                            </tbody>
                                        </table>
                                    </div>
                                ) : webrtcExecuted ? (
                                    <div className="text-xs text-emerald-600 dark:text-emerald-400">
                                        {networkT.diagnostics.webrtc.emptyScanned}
                                    </div>
                                ) : (
                                    <div className="text-xs text-slate-500 dark:text-slate-400">
                                        {networkT.diagnostics.webrtc.desc}
                                    </div>
                                )}
                            </div>

                            {/* DNS Leak Detect (Client Direct Only) */}
                            <div className="p-5 space-y-3">
                                <div className="flex items-start justify-between gap-3">
                                    <div className="space-y-0.5">
                                        <div className="flex items-center gap-2">
                                            <Shield size={15} className="text-orange-500 shrink-0" />
                                            <h4 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                                                {networkT.diagnostics.dns.title}
                                            </h4>
                                        </div>
                                        <div className="text-xs text-slate-500 dark:text-slate-400">
                                            {networkT.origin.clientOnly}
                                        </div>
                                    </div>
                                    <Button
                                        onClick={handleDnsCheck}
                                        isLoading={checkingDns}
                                        variant="secondary"
                                        size="xs"
                                        className="whitespace-nowrap shrink-0"
                                    >
                                        {networkT.diagnostics.dns.btn}
                                    </Button>
                                </div>

                                {dnsInfo ? (
                                    <div className="grid grid-cols-2 gap-4 pt-1">
                                        <div>
                                            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                                {networkT.diagnostics.dns.label_ip}
                                            </div>
                                            <div className="mt-0.5 font-mono tabular-nums text-sm font-semibold text-slate-800 dark:text-slate-100">
                                                {dnsInfo.ip}
                                            </div>
                                        </div>
                                        <div>
                                            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                                {networkT.diagnostics.dns.label_geo}
                                            </div>
                                            <div className="mt-0.5 text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">
                                                {dnsInfo.geo}
                                            </div>
                                        </div>
                                    </div>
                                ) : dnsError ? (
                                    <div className="text-xs text-red-600 dark:text-red-400 flex items-start gap-1.5">
                                        <AlertCircle size={14} className="mt-0.5 shrink-0" />
                                        <span>{dnsError}</span>
                                    </div>
                                ) : (
                                    <div className="text-xs text-slate-500 dark:text-slate-400">
                                        {networkT.diagnostics.dns.desc}
                                    </div>
                                )}
                            </div>

                            {/* Protocol Support */}
                            <div className="p-5 space-y-3">
                                <div className="flex items-center justify-between gap-3">
                                    <div className="flex items-center gap-2">
                                        <Zap size={15} className="text-emerald-500 shrink-0" />
                                        <h4 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                                            {networkT.diagnostics.proto.title}
                                        </h4>
                                    </div>
                                    <Button
                                        onClick={handleProtoCheck}
                                        isLoading={checkingProto}
                                        variant="secondary"
                                        size="xs"
                                        className="whitespace-nowrap shrink-0"
                                    >
                                        {networkT.diagnostics.proto.btn}
                                    </Button>
                                </div>

                                {protocols ? (
                                    <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                                        {(
                                            [
                                                { label: networkT.diagnostics.proto.h2, entry: protocols.h2 },
                                                { label: networkT.diagnostics.proto.h3, entry: protocols.h3 },
                                            ] as const
                                        ).map(({ label, entry }) => {
                                            const badge = renderProtocolStatusLabel(entry);
                                            return (
                                                <div
                                                    key={label}
                                                    className="px-3 py-2.5 flex items-center justify-between gap-3 text-xs"
                                                >
                                                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                                                        {label}
                                                    </span>
                                                    <span className={`font-medium text-right ${badge.colorClass}`}>
                                                        {badge.text}
                                                    </span>
                                                </div>
                                            );
                                        })}
                                    </div>
                                ) : (
                                    <div className="text-xs text-slate-500 dark:text-slate-400">
                                        {networkT.diagnostics.proto.desc}
                                    </div>
                                )}
                            </div>
                        </div>
                    </section>

                    {/* Right Column: Connectivity & CDN */}
                    <div className="space-y-6">
                        {/* Connectivity Test */}
                        <section className="bg-white dark:bg-slate-900/50 p-5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-4">
                            <div className="flex items-center gap-2.5">
                                <Wifi size={18} className="text-indigo-500" />
                                <h3 className="font-semibold text-slate-800 dark:text-slate-100">
                                    {networkT.connectivity.title}
                                </h3>
                            </div>
                            <div className="flex gap-2">
                                <input
                                    type="text"
                                    value={testUrl}
                                    onChange={(e) => setTestUrl(e.target.value)}
                                    placeholder={networkT.connectivity.placeholder}
                                    aria-label={networkT.connectivity.placeholder}
                                    className="flex-1 min-w-0 px-3.5 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-200 focus:ring-2 focus:ring-indigo-500 outline-none transition-shadow"
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') void runConnectivityTest();
                                    }}
                                />
                                <Button
                                    onClick={runConnectivityTest}
                                    disabled={!testUrl.trim()}
                                    isLoading={testingConn}
                                    className="whitespace-nowrap shrink-0"
                                >
                                    {networkT.connectivity.btn}
                                </Button>
                            </div>

                            {testResult && (
                                <div
                                    className={`p-3.5 rounded-lg border text-xs space-y-1.5 ${
                                        testResult.status === 'success' || testResult.status === 'opaque'
                                            ? 'bg-emerald-50/70 dark:bg-emerald-950/25 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70'
                                            : testResult.status === 'blocked'
                                              ? 'bg-amber-50/70 dark:bg-amber-950/25 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/70'
                                              : 'bg-red-50/70 dark:bg-red-950/25 text-red-800 dark:text-red-300 border-red-200 dark:border-red-800/70'
                                    }`}
                                >
                                    <div className="flex justify-between items-center font-semibold text-sm">
                                        <span>{networkT.connectivity.label_status}</span>
                                        <span>{networkT.connectivity.statuses[testResult.status]}</span>
                                    </div>
                                    <div className="flex justify-between items-center opacity-85">
                                        <span>{networkT.connectivity.label_origin}</span>
                                        <span>{originLabel(testResult.origin)}</span>
                                    </div>
                                    {testResult.code !== undefined && (
                                        <div className="flex justify-between items-center opacity-85">
                                            <span>{networkT.connectivity.label_code}</span>
                                            <span className="font-mono tabular-nums">{testResult.code}</span>
                                        </div>
                                    )}
                                    {testResult.latency !== undefined && (
                                        <div className="flex justify-between items-center opacity-85">
                                            <span>{networkT.connectivity.label_latency}</span>
                                            <span className="font-mono tabular-nums">{testResult.latency} ms</span>
                                        </div>
                                    )}
                                    {testResult.error && (
                                        <div className="pt-1 font-mono text-[11px] break-words opacity-90">
                                            {testResult.error}
                                        </div>
                                    )}
                                </div>
                            )}
                        </section>

                        {/* CDN Status */}
                        <section className="bg-white dark:bg-slate-900/50 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex justify-between items-center">
                                <div className="flex items-center gap-2.5">
                                    <Activity size={18} className="text-teal-500" />
                                    <h3 className="font-semibold text-slate-800 dark:text-slate-100">
                                        {networkT.cdn.title}
                                    </h3>
                                </div>
                                <Button
                                    onClick={checkAllCDNs}
                                    variant="secondary"
                                    size="xs"
                                    className="whitespace-nowrap shrink-0"
                                >
                                    {networkT.cdn.check_all}
                                </Button>
                            </div>

                            <div className="divide-y divide-slate-100 dark:divide-slate-800">
                                {cdns.map((cdn) => (
                                    <div
                                        key={cdn.name}
                                        className="px-5 py-3 flex items-center justify-between gap-3 text-xs"
                                    >
                                        <span className="font-medium text-slate-700 dark:text-slate-200">
                                            {cdn.name}
                                        </span>
                                        <div className="flex items-center justify-end gap-2 shrink-0">
                                            {cdn.status === 'idle' && (
                                                <span className="text-slate-400">{networkT.cdn.idle}</span>
                                            )}
                                            {cdn.status === 'loading' && (
                                                <Activity className="animate-spin text-teal-500" size={14} />
                                            )}
                                            {cdn.status === 'success' && (
                                                <span className="font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">
                                                    {cdn.latency} ms
                                                </span>
                                            )}
                                            {cdn.status === 'error' && (
                                                <span className="inline-flex items-center gap-1 font-medium text-red-600 dark:text-red-400">
                                                    <AlertCircle size={13} />
                                                    <span>{networkT.cdn.error}</span>
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </section>
                    </div>
                </div>
            </div>
        </Modal>
    );
};
