import {
    expandIpv6Groups,
    isBlockedIpAddress,
    isBlockedIpv4,
    isBlockedIpv6,
    parseIpv4ToUint32,
    stripIpv6Brackets,
} from '../../utils/ipClassification';

export type TransportOrigin = 'direct' | 'userscript' | 'proxy' | 'blocked';

export type WebRTCCandidateCategory =
    | 'mdns'
    | 'private_lan'
    | 'public_v4'
    | 'public_v6'
    | 'relay'
    | 'unknown';

export interface IpInfo {
    ip?: string;
    success?: boolean;
    type?: string;
    continent?: string;
    country?: string;
    countryCode?: string;
    region?: string;
    regionCode?: string;
    city?: string;
    isp?: string;
    asn?: number;
    timezone?: string;
    longitude?: string;
    latitude?: string;
    postalCode?: string;
    fraudScore?: number;
    isResidential?: boolean;
    isBroadcast?: boolean;
    userAgent?: string;
    origin?: TransportOrigin;
    httpStatus?: number;
    error?: string;
}

export interface WebRTCCandidate {
    id: string;
    ip: string;
    port: number;
    protocol: string;
    type: string;
    category: WebRTCCandidateCategory;
    raw: string;
}

export interface DnsInfo {
    ip: string;
    geo: string;
    origin: TransportOrigin;
}

export interface Ipv6CheckResult {
    status: 'supported' | 'unsupported' | 'aborted';
    ip?: string;
    origin: TransportOrigin;
    error?: string;
}

export type ProtocolProbeStatus = 'supported' | 'unverified_timing' | 'unsupported' | 'error';

export interface ProtocolEntry {
    status: ProtocolProbeStatus;
    rawProtocol: string;
}

export interface ProtocolSupportResult {
    h2: ProtocolEntry;
    h3: ProtocolEntry;
}

export interface ConnectivityResult {
    status: 'success' | 'opaque' | 'error' | 'blocked';
    latency?: number;
    code?: number;
    origin: TransportOrigin;
    finalUrl?: string;
    error?: string;
}

export interface CDNStatus {
    name: string;
    url: string;
    status: 'idle' | 'loading' | 'success' | 'error';
    latency?: number;
    httpCode?: number;
    origin?: TransportOrigin;
    error?: string;
}

export type PrivacyCheckSeverity = 'ok' | 'info' | 'warning' | 'danger';

export type PrivacyFindingCode =
    | 'webrtc_ip_mismatch'
    | 'webrtc_vs_proxy_exit'
    | 'webrtc_ip_aligned'
    | 'webrtc_mdns_protected'
    | 'webrtc_lan_exposed'
    | 'webrtc_blocked_or_empty'
    | 'dns_proxied_unreliable'
    | 'dns_geo_mismatch'
    | 'dns_geo_aligned'
    | 'dns_blocked_or_failed';

export interface PrivacyFinding {
    code: PrivacyFindingCode;
    severity: PrivacyCheckSeverity;
    details?: Record<string, string>;
}

export interface PrivacyCorrelationResult {
    overall: 'idle' | 'aligned' | 'leak_warning' | 'partial';
    findings: PrivacyFinding[];
    leakedPublicIps: string[];
    exposedLanIps: string[];
}

export function classifyWebRTCCandidate(rawIp: string, candidateType: string): WebRTCCandidateCategory {
    const ip = rawIp.trim();
    const typeLower = candidateType.trim().toLowerCase();

    if (typeLower === 'relay') {
        return 'relay';
    }
    if (!ip || ip === '?') {
        return 'unknown';
    }
    if (ip.toLowerCase().endsWith('.local')) {
        return 'mdns';
    }
    if (parseIpv4ToUint32(ip) !== null) {
        return isBlockedIpv4(ip) ? 'private_lan' : 'public_v4';
    }
    if (ip.includes(':')) {
        return isBlockedIpv6(ip) ? 'private_lan' : 'public_v6';
    }
    return 'unknown';
}

export function parseIceCandidateString(
    candidateStr: string,
    overrides?: {
        address?: string | null;
        port?: number | null;
        protocol?: string | null;
        type?: string | null;
    },
    idOverride?: string
): WebRTCCandidate | null {
    const trimmed = candidateStr.trim();
    if (!trimmed) return null;

    const parts = trimmed.split(/\s+/);
    const typIdx = parts.indexOf('typ');

    const rawIpToken = (overrides?.address || parts[4] || '').trim();
    const ip = stripIpv6Brackets(rawIpToken);
    const portCandidate = overrides?.port ?? (parts[5] ? Number.parseInt(parts[5], 10) : 0);
    const port = Number.isFinite(portCandidate) && portCandidate > 0 ? portCandidate : 0;
    const protocol = (overrides?.protocol || parts[2] || 'udp').toLowerCase();
    const type = (
        overrides?.type ||
        (typIdx !== -1 && parts[typIdx + 1] ? parts[typIdx + 1] : parts[7] || 'unknown')
    ).toLowerCase();

    if (!ip) return null;

    const category = classifyWebRTCCandidate(ip, type);
    const id = idOverride || `${category}:${ip}:${port}:${protocol}:${type}`;

    return {
        id,
        ip,
        port,
        protocol,
        type,
        category,
        raw: candidateStr,
    };
}

export function ipAddressesMatch(a: string, b: string): boolean {
    const cleanA = stripIpv6Brackets(a.trim()).toLowerCase();
    const cleanB = stripIpv6Brackets(b.trim()).toLowerCase();
    if (!cleanA || !cleanB) return false;
    if (cleanA === cleanB) return true;

    const groupsA = expandIpv6Groups(cleanA);
    const groupsB = expandIpv6Groups(cleanB);
    if (groupsA && groupsB) {
        return groupsA.every((g, idx) => g === groupsB[idx]);
    }
    return false;
}

export function classifyProtocolResult(
    nextHopProtocol: string | undefined,
    requestSucceeded: boolean,
    expected: 'h2' | 'h3'
): ProtocolEntry {
    const raw = (nextHopProtocol || '').trim().toLowerCase();
    if (!requestSucceeded) {
        return { status: 'error', rawProtocol: raw || 'error' };
    }

    if (expected === 'h2') {
        if (raw === 'h2' || raw === 'h2c') {
            return { status: 'supported', rawProtocol: raw };
        }
        if (!raw || raw === 'any') {
            return { status: 'unverified_timing', rawProtocol: raw || 'any' };
        }
        return { status: 'unsupported', rawProtocol: raw };
    }

    if (raw === 'h3' || raw.startsWith('h3-') || raw.startsWith('quic')) {
        return { status: 'supported', rawProtocol: raw };
    }
    if (!raw || raw === 'any') {
        return { status: 'unverified_timing', rawProtocol: raw || 'any' };
    }
    return { status: 'unsupported', rawProtocol: raw };
}

function buildCountryAliasSet(countryCode?: string, countryName?: string): Set<string> {
    const aliases = new Set<string>();
    const addToken = (val?: string) => {
        if (!val) return;
        const clean = val.trim().toLowerCase();
        if (clean) aliases.add(clean);
    };

    addToken(countryCode);
    addToken(countryName);

    const code = countryCode?.trim().toUpperCase();
    if (code && /^[A-Z]{2}$/.test(code)) {
        try {
            const displayNames = new Intl.DisplayNames(['en'], { type: 'region' });
            addToken(displayNames.of(code));
        } catch {
            // Intl.DisplayNames unavailable
        }
        if (code === 'US') {
            aliases.add('united states');
            aliases.add('united states of america');
            aliases.add('usa');
        } else if (code === 'GB' || code === 'UK') {
            aliases.add('gb');
            aliases.add('uk');
            aliases.add('united kingdom');
            aliases.add('great britain');
        } else if (code === 'KR') {
            aliases.add('south korea');
            aliases.add('republic of korea');
            aliases.add('korea');
        } else if (code === 'TW') {
            aliases.add('taiwan');
            aliases.add('taiwan, province of china');
        } else if (code === 'HK') {
            aliases.add('hong kong');
        } else if (code === 'RU') {
            aliases.add('russia');
            aliases.add('russian federation');
        }
    }

    return aliases;
}

function extractDnsCountryToken(geo: string): string | null {
    const trimmed = geo.trim();
    if (!trimmed) return null;
    const lower = trimmed.toLowerCase();
    if (lower === 'unknown' || lower === 'n/a' || lower === 'none') {
        return null;
    }
    const separatorMatch = trimmed.split(/\s+-\s+|,/);
    const primary = (separatorMatch[0] || '').trim().toLowerCase();
    return primary || null;
}

export interface PrivacyCorrelationInput {
    ipv4?: IpInfo | null;
    ipv6Result?: Ipv6CheckResult | null;
    webrtcCandidates: WebRTCCandidate[];
    webrtcExecuted: boolean;
    dnsInfo?: DnsInfo | null;
    dnsError?: string | null;
}

export function correlateNetworkPrivacy(input: PrivacyCorrelationInput): PrivacyCorrelationResult {
    const { ipv4, ipv6Result, webrtcCandidates, webrtcExecuted, dnsInfo, dnsError } = input;
    const validIpv4 = ipv4 && !ipv4.error && ipv4.ip ? ipv4 : null;
    const validIpv6 =
        ipv6Result && ipv6Result.status === 'supported' && ipv6Result.ip ? ipv6Result.ip : null;

    const hasAnySignal = Boolean(
        validIpv4 || validIpv6 || webrtcExecuted || webrtcCandidates.length > 0 || dnsInfo || dnsError
    );

    if (!hasAnySignal) {
        return {
            overall: 'idle',
            findings: [],
            leakedPublicIps: [],
            exposedLanIps: [],
        };
    }

    const findings: PrivacyFinding[] = [];
    const leakedPublicIps: string[] = [];
    const exposedLanIps: string[] = [];

    // 1. WebRTC Correlation
    if (webrtcExecuted || webrtcCandidates.length > 0) {
        const publicV4s = Array.from(
            new Set(webrtcCandidates.filter((c) => c.category === 'public_v4').map((c) => c.ip))
        );
        const publicV6s = Array.from(
            new Set(webrtcCandidates.filter((c) => c.category === 'public_v6').map((c) => c.ip))
        );
        const privateLans = Array.from(
            new Set(webrtcCandidates.filter((c) => c.category === 'private_lan').map((c) => c.ip))
        );
        const mdnsCount = webrtcCandidates.filter((c) => c.category === 'mdns').length;
        exposedLanIps.push(...privateLans);

        const publicWebRtcIps = [...publicV4s, ...publicV6s];

        if (publicWebRtcIps.length > 0) {
            const mismatchedV4 =
                validIpv4 && validIpv4.origin !== 'proxy' && !isBlockedIpAddress(validIpv4.ip || '')
                    ? publicV4s.filter((ip) => ip !== validIpv4.ip)
                    : [];
            const mismatchedV6 = validIpv6
                ? publicV6s.filter((ip) => ip.toLowerCase() !== validIpv6.toLowerCase())
                : [];
            const allMismatched = [...mismatchedV4, ...mismatchedV6];

            if (allMismatched.length > 0) {
                leakedPublicIps.push(...allMismatched);
                findings.push({
                    code: 'webrtc_ip_mismatch',
                    severity: 'danger',
                    details: {
                        leakedIps: allMismatched.join(', '),
                        exitIp: [validIpv4?.ip, validIpv6].filter(Boolean).join(' / '),
                    },
                });
            } else if (validIpv4 && validIpv4.origin === 'proxy') {
                findings.push({
                    code: 'webrtc_vs_proxy_exit',
                    severity: 'warning',
                    details: {
                        webrtcIps: publicWebRtcIps.join(', '),
                        exitIp: validIpv4.ip || '',
                    },
                });
            } else if (validIpv4 || validIpv6) {
                findings.push({
                    code: 'webrtc_ip_aligned',
                    severity: 'ok',
                    details: {
                        webrtcIps: publicWebRtcIps.join(', '),
                    },
                });
            }
        } else if (mdnsCount > 0 && privateLans.length === 0) {
            findings.push({
                code: 'webrtc_mdns_protected',
                severity: 'ok',
            });
        } else if (privateLans.length > 0) {
            findings.push({
                code: 'webrtc_lan_exposed',
                severity: 'info',
                details: {
                    lanIps: privateLans.join(', '),
                },
            });
        } else {
            findings.push({
                code: 'webrtc_blocked_or_empty',
                severity: 'ok',
            });
        }
    }

    // 2. DNS Correlation
    if (dnsInfo) {
        if (dnsInfo.origin === 'proxy') {
            findings.push({
                code: 'dns_proxied_unreliable',
                severity: 'warning',
                details: { dnsIp: dnsInfo.ip },
            });
        } else if (validIpv4 && validIpv4.origin !== 'proxy' && !isBlockedIpAddress(validIpv4.ip || '')) {
            const dnsCountry = extractDnsCountryToken(dnsInfo.geo);
            const ipCountryAliases = buildCountryAliasSet(validIpv4.countryCode, validIpv4.country);
            if (dnsCountry && ipCountryAliases.size > 0) {
                const aligned = Array.from(ipCountryAliases).some(
                    (alias) => alias === dnsCountry || dnsCountry.includes(alias) || alias.includes(dnsCountry)
                );
                if (!aligned) {
                    findings.push({
                        code: 'dns_geo_mismatch',
                        severity: 'warning',
                        details: {
                            dnsGeo: dnsInfo.geo,
                            ipCountry: validIpv4.country || validIpv4.countryCode || 'Unknown',
                        },
                    });
                } else {
                    findings.push({
                        code: 'dns_geo_aligned',
                        severity: 'ok',
                        details: { dnsGeo: dnsInfo.geo },
                    });
                }
            }
        }
    } else if (dnsError) {
        findings.push({
            code: 'dns_blocked_or_failed',
            severity: 'info',
        });
    }

    const hasDangerOrWarning = findings.some((f) => f.severity === 'danger' || f.severity === 'warning');
    const hasCoreCoverage =
        Boolean(validIpv4) &&
        (webrtcExecuted || webrtcCandidates.length > 0) &&
        Boolean(dnsInfo);

    let overall: PrivacyCorrelationResult['overall'];
    if (hasDangerOrWarning) {
        overall = 'leak_warning';
    } else if (!hasCoreCoverage) {
        overall = 'partial';
    } else {
        overall = 'aligned';
    }

    return {
        overall,
        findings,
        leakedPublicIps,
        exposedLanIps,
    };
}

export interface DiagnosticReportInput {
    generatedAt: string;
    ipv4: IpInfo | null;
    ipv4Source: string;
    ipv6: Ipv6CheckResult | null;
    ipv6Source: string;
    webrtcCandidates: WebRTCCandidate[];
    webrtcExecuted: boolean;
    dnsInfo: DnsInfo | null;
    dnsError: string | null;
    protocols: ProtocolSupportResult | null;
    connectivityUrl: string;
    connectivityResult: ConnectivityResult | null;
    cdns: CDNStatus[];
    correlation: PrivacyCorrelationResult;
}

export function buildDiagnosticReportPayload(input: DiagnosticReportInput) {
    return {
        schema: 'browserscope.network-diagnostics/v2',
        generatedAt: input.generatedAt,
        privacySummary: input.correlation,
        ipv4: {
            source: input.ipv4Source,
            result: input.ipv4,
        },
        ipv6: {
            source: input.ipv6Source,
            result: input.ipv6,
        },
        webrtc: {
            executed: input.webrtcExecuted,
            candidateCount: input.webrtcCandidates.length,
            candidates: input.webrtcCandidates,
        },
        dns: {
            result: input.dnsInfo,
            error: input.dnsError,
        },
        protocols: input.protocols,
        connectivity: input.connectivityResult
            ? { targetUrl: input.connectivityUrl, ...input.connectivityResult }
            : null,
        cdnChecks: input.cdns.map((c) => ({
            name: c.name,
            url: c.url,
            status: c.status,
            latencyMs: c.latency ?? null,
            httpCode: c.httpCode ?? null,
            origin: c.origin ?? null,
            error: c.error ?? null,
        })),
    };
}

export function formatDiagnosticReportText(input: DiagnosticReportInput): string {
    const lines: string[] = [];
    lines.push('=== Network Diagnostics Report ===');
    lines.push(`Generated At: ${input.generatedAt}`);
    lines.push(`Privacy Correlation: ${input.correlation.overall.toUpperCase()}`);
    if (input.correlation.findings.length > 0) {
        for (const finding of input.correlation.findings) {
            const detailStr = finding.details
                ? ` (${Object.entries(finding.details).map(([k, v]) => `${k}=${v}`).join(', ')})`
                : '';
            lines.push(`  - [${finding.severity.toUpperCase()}] ${finding.code}${detailStr}`);
        }
    }

    lines.push('');
    lines.push('--- IPv4 ---');
    if (input.ipv4 && !input.ipv4.error) {
        lines.push(`Source: ${input.ipv4Source} | Origin: ${input.ipv4.origin || 'direct'}`);
        lines.push(`IP: ${input.ipv4.ip || 'N/A'}`);
        lines.push(`Location: ${[input.ipv4.city, input.ipv4.region, input.ipv4.countryCode || input.ipv4.country].filter(Boolean).join(', ') || 'N/A'}`);
        lines.push(`ISP / ASN: ${input.ipv4.isp || 'N/A'}${input.ipv4.asn ? ` (AS${input.ipv4.asn})` : ''}`);
    } else if (input.ipv4?.error) {
        lines.push(`Error (${input.ipv4Source}): ${input.ipv4.error}`);
    } else {
        lines.push('Not tested');
    }

    lines.push('');
    lines.push('--- IPv6 (Client Direct Only) ---');
    if (input.ipv6) {
        lines.push(`Source: ${input.ipv6Source} | Status: ${input.ipv6.status} | Origin: ${input.ipv6.origin}`);
        if (input.ipv6.ip) lines.push(`IP: ${input.ipv6.ip}`);
        if (input.ipv6.error) lines.push(`Detail: ${input.ipv6.error}`);
    } else {
        lines.push('Not tested');
    }

    lines.push('');
    lines.push('--- WebRTC Candidates ---');
    if (!input.webrtcExecuted) {
        lines.push('Not tested');
    } else if (input.webrtcCandidates.length === 0) {
        lines.push('0 candidates gathered');
    } else {
        for (const c of input.webrtcCandidates) {
            lines.push(`  - [${c.category}] ${c.type} ${c.protocol.toUpperCase()} ${c.ip}:${c.port}`);
        }
    }

    lines.push('');
    lines.push('--- DNS Resolver (Client Direct Only) ---');
    if (input.dnsInfo) {
        lines.push(`IP: ${input.dnsInfo.ip} | Geo: ${input.dnsInfo.geo} | Origin: ${input.dnsInfo.origin}`);
    } else if (input.dnsError) {
        lines.push(`Error: ${input.dnsError}`);
    } else {
        lines.push('Not tested');
    }

    lines.push('');
    lines.push('--- Protocols ---');
    if (input.protocols) {
        lines.push(`HTTP/2: ${input.protocols.h2.status} (${input.protocols.h2.rawProtocol})`);
        lines.push(`HTTP/3: ${input.protocols.h3.status} (${input.protocols.h3.rawProtocol})`);
    } else {
        lines.push('Not tested');
    }

    if (input.connectivityResult) {
        lines.push('');
        lines.push('--- Connectivity Test ---');
        lines.push(`URL: ${input.connectivityUrl}`);
        lines.push(
            `Status: ${input.connectivityResult.status} | Origin: ${input.connectivityResult.origin}` +
            (input.connectivityResult.code !== undefined ? ` | HTTP ${input.connectivityResult.code}` : '') +
            (input.connectivityResult.latency !== undefined ? ` | ${input.connectivityResult.latency} ms` : '')
        );
        if (input.connectivityResult.error) {
            lines.push(`Error: ${input.connectivityResult.error}`);
        }
    }

    const testedCdns = input.cdns.filter((c) => c.status !== 'idle');
    if (testedCdns.length > 0) {
        lines.push('');
        lines.push('--- CDN Checks ---');
        for (const cdn of testedCdns) {
            lines.push(
                `  - ${cdn.name}: ${cdn.status}` +
                (cdn.latency !== undefined ? ` (${cdn.latency} ms)` : '') +
                (cdn.httpCode !== undefined ? ` [HTTP ${cdn.httpCode}]` : '')
            );
        }
    }

    return lines.join('\n');
}
