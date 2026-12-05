import { describe, it, expect, vi, afterEach } from 'vitest';
import {
    buildDiagnosticReportPayload,
    classifyProtocolResult,
    classifyWebRTCCandidate,
    correlateNetworkPrivacy,
    formatDiagnosticReportText,
    ipAddressesMatch,
    parseIceCandidateString,
} from '../services/detectors/networkPrivacyCorrelator';
import { detectDns, detectIpv6 } from '../services/detectors/networkDiagnostics';

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe('networkPrivacyCorrelator & client-only probe guarantees', () => {
    describe('WebRTC candidate parsing & classification', () => {
        it('classifies mDNS .local, RFC1918 LAN, public IPv4, public IPv6, and relay candidates', () => {
            expect(classifyWebRTCCandidate('4e8b5c2a-1234.local', 'host')).toBe('mdns');
            expect(classifyWebRTCCandidate('192.168.1.42', 'host')).toBe('private_lan');
            expect(classifyWebRTCCandidate('10.0.0.5', 'host')).toBe('private_lan');
            expect(classifyWebRTCCandidate('fe80::1', 'host')).toBe('private_lan');
            expect(classifyWebRTCCandidate('203.0.113.10', 'srflx')).toBe('private_lan');
            expect(classifyWebRTCCandidate('198.51.100.1', 'srflx')).toBe('private_lan');
            expect(classifyWebRTCCandidate('1.2.3.4', 'srflx')).toBe('public_v4');
            expect(classifyWebRTCCandidate('2606:4700:4700::1111', 'srflx')).toBe('public_v6');
            expect(classifyWebRTCCandidate('198.19.0.1', 'relay')).toBe('relay');
        });

        it('parses standard SDP candidate lines cleanly and strips brackets from IPv6 addresses', () => {
            const parsed = parseIceCandidateString(
                'candidate:842163049 1 udp 1677729535 198.51.100.2 54321 typ srflx raddr 192.168.1.10 rport 54321 generation 0'
            );
            expect(parsed).not.toBeNull();
            expect(parsed?.ip).toBe('198.51.100.2');
            expect(parsed?.port).toBe(54321);
            expect(parsed?.protocol).toBe('udp');
            expect(parsed?.type).toBe('srflx');

            const parsedV6 = parseIceCandidateString(
                'candidate:1 1 udp 1677729535 [2600:1900:0:3801::900] 36675 typ srflx'
            );
            expect(parsedV6?.ip).toBe('2600:1900:0:3801::900');
            expect(parsedV6?.category).toBe('public_v6');

            expect(ipAddressesMatch('[2600:1900:0:3801::900]', '2600:1900:0000:3801:0000:0000:0000:0900')).toBe(true);
        });
    });

    describe('Protocol support classification', () => {
        it('distinguishes supported h2/h3 variants, restricted timing headers, unsupported, and errors', () => {
            expect(classifyProtocolResult('h2', true, 'h2')).toEqual({ status: 'supported', rawProtocol: 'h2' });
            expect(classifyProtocolResult('h3-29', true, 'h3')).toEqual({ status: 'supported', rawProtocol: 'h3-29' });
            expect(classifyProtocolResult('quic', true, 'h3')).toEqual({ status: 'supported', rawProtocol: 'quic' });
            expect(classifyProtocolResult('any', true, 'h2')).toEqual({ status: 'unverified_timing', rawProtocol: 'any' });
            expect(classifyProtocolResult('', true, 'h3')).toEqual({ status: 'unverified_timing', rawProtocol: 'any' });
            expect(classifyProtocolResult('http/1.1', true, 'h2')).toEqual({ status: 'unsupported', rawProtocol: 'http/1.1' });
            expect(classifyProtocolResult(undefined, false, 'h3')).toEqual({ status: 'error', rawProtocol: 'error' });
        });
    });

    describe('Cross-dimensional privacy leak correlation', () => {
        it('flags WebRTC public IP leak when srflx IP differs from exit IPv4', () => {
            const result = correlateNetworkPrivacy({
                ipv4: { ip: '1.1.1.1', country: 'Australia', countryCode: 'AU', origin: 'direct' },
                ipv6Result: null,
                webrtcExecuted: true,
                webrtcCandidates: [
                    {
                        id: '1',
                        ip: '8.8.4.4',
                        port: 51000,
                        protocol: 'udp',
                        type: 'srflx',
                        category: 'public_v4',
                        raw: '',
                    },
                ],
                dnsInfo: { ip: '1.0.0.1', geo: 'Australia - Sydney', origin: 'direct' },
                dnsError: null,
            });

            expect(result.overall).toBe('leak_warning');
            expect(result.leakedPublicIps).toEqual(['8.8.4.4']);
            expect(result.findings.some((f) => f.code === 'webrtc_ip_mismatch')).toBe(true);
            expect(result.findings.some((f) => f.code === 'dns_geo_aligned')).toBe(true);
        });

        it('flags DNS geolocation mismatch when DNS resolver country disagrees with exit IP country', () => {
            const result = correlateNetworkPrivacy({
                ipv4: { ip: '1.1.1.1', country: 'Japan', countryCode: 'JP', origin: 'direct' },
                ipv6Result: null,
                webrtcExecuted: true,
                webrtcCandidates: [
                    {
                        id: 'm1',
                        ip: 'abc.local',
                        port: 5000,
                        protocol: 'udp',
                        type: 'host',
                        category: 'mdns',
                        raw: '',
                    },
                ],
                dnsInfo: { ip: '8.8.8.8', geo: 'United States - Ashburn', origin: 'direct' },
                dnsError: null,
            });

            expect(result.overall).toBe('leak_warning');
            expect(result.findings.some((f) => f.code === 'webrtc_mdns_protected')).toBe(true);
            expect(result.findings.some((f) => f.code === 'dns_geo_mismatch')).toBe(true);
        });

        it('returns aligned when WebRTC mDNS/matching IP and DNS geolocation match exit IP', () => {
            const result = correlateNetworkPrivacy({
                ipv4: { ip: '8.8.8.8', country: 'United States', countryCode: 'US', origin: 'direct' },
                ipv6Result: null,
                webrtcExecuted: true,
                webrtcCandidates: [
                    {
                        id: 'w1',
                        ip: '8.8.8.8',
                        port: 44444,
                        protocol: 'udp',
                        type: 'srflx',
                        category: 'public_v4',
                        raw: '',
                    },
                ],
                dnsInfo: { ip: '8.8.4.4', geo: 'United States - Mountain View', origin: 'direct' },
                dnsError: null,
            });

            expect(result.overall).toBe('aligned');
            expect(result.leakedPublicIps).toEqual([]);
        });
    });

    describe('Diagnostic report export builders', () => {
        it('generates structured JSON payload and readable plain-text summary', () => {
            const correlation = correlateNetworkPrivacy({
                ipv4: { ip: '1.1.1.1', country: 'United States', countryCode: 'US', origin: 'direct' },
                ipv6Result: { status: 'unsupported', origin: 'direct', error: 'timeout' },
                webrtcExecuted: true,
                webrtcCandidates: [],
                dnsInfo: { ip: '1.0.0.1', geo: 'United States - Los Angeles', origin: 'direct' },
                dnsError: null,
            });

            const input = {
                generatedAt: '2026-12-05T05:00:00.000Z',
                ipv4: { ip: '1.1.1.1', country: 'United States', countryCode: 'US', isp: 'Cloudflare', asn: 13335, origin: 'direct' as const },
                ipv4Source: 'ippure',
                ipv6: { status: 'unsupported' as const, origin: 'direct' as const, error: 'timeout' },
                ipv6Source: 'ipify',
                webrtcCandidates: [],
                webrtcExecuted: true,
                dnsInfo: { ip: '1.0.0.1', geo: 'United States - Los Angeles', origin: 'direct' as const },
                dnsError: null,
                protocols: {
                    h2: { status: 'supported' as const, rawProtocol: 'h2' },
                    h3: { status: 'unverified_timing' as const, rawProtocol: 'any' },
                },
                connectivityUrl: 'https://example.com',
                connectivityResult: { status: 'opaque' as const, latency: 42, origin: 'direct' as const },
                cdns: [{ name: 'Tailwind CSS', url: 'https://cdn.tailwindcss.com', status: 'success' as const, latency: 25, origin: 'direct' as const }],
                correlation,
            };

            const jsonPayload = buildDiagnosticReportPayload(input);
            expect(jsonPayload.schema).toBe('browserscope.network-diagnostics/v2');
            expect(jsonPayload.privacySummary.overall).toBe('aligned');
            expect(jsonPayload.cdnChecks).toHaveLength(1);

            const text = formatDiagnosticReportText(input);
            expect(text).toContain('Privacy Correlation: ALIGNED');
            expect(text).toContain('1.1.1.1');
            expect(text).toContain('AS13335');
            expect(text).toContain('Tailwind CSS: success (25 ms)');
        });
    });

    describe('Client-only boundary for DNS & IPv6 probes', () => {
        it('never calls /api/proxy in detectDns or detectIpv6 even when enableUdp=true', async () => {
            const fetchSpy = vi.fn(async (input: RequestInfo | URL) => {
                const url = String(input);
                if (url.includes('/api/proxy')) {
                    throw new Error('Unexpected proxy call');
                }
                if (url.includes('edns.ip-api.com')) {
                    return new Response(JSON.stringify({ dns: { ip: '9.9.9.9', geo: 'Switzerland - Zurich' } }), {
                        status: 200,
                        headers: { 'Content-Type': 'application/json' },
                    });
                }
                return new Response(JSON.stringify({ ip: '2001:4860:4860::8888' }), {
                    status: 200,
                    headers: { 'Content-Type': 'application/json' },
                });
            });
            vi.stubGlobal('fetch', fetchSpy);

            const dnsRes = await detectDns(true);
            expect(dnsRes).toEqual({ ip: '9.9.9.9', geo: 'Switzerland - Zurich', origin: 'direct' });

            const v6Res = await detectIpv6('ipify', true);
            expect(v6Res).toEqual({ status: 'supported', ip: '2001:4860:4860::8888', origin: 'direct' });

            expect(fetchSpy).toHaveBeenCalledTimes(2);
            expect(fetchSpy.mock.calls.every(([u]) => !String(u).includes('/api/proxy'))).toBe(true);
        });
    });
});
