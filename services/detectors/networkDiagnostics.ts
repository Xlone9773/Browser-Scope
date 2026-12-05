import {
    classifyProtocolResult,
    ConnectivityResult,
    DnsInfo,
    IpInfo,
    Ipv6CheckResult,
    parseIceCandidateString,
    ProtocolSupportResult,
    TransportOrigin,
    WebRTCCandidate,
} from './networkPrivacyCorrelator';

export type {
    CDNStatus,
    ConnectivityResult,
    DnsInfo,
    IpInfo,
    Ipv6CheckResult,
    PrivacyCorrelationResult,
    PrivacyFinding,
    PrivacyFindingCode,
    ProtocolEntry,
    ProtocolProbeStatus,
    ProtocolSupportResult,
    TransportOrigin,
    WebRTCCandidate,
    WebRTCCandidateCategory,
} from './networkPrivacyCorrelator';

export const DEFAULT_STUN_SERVERS: ReadonlyArray<RTCIceServer> = [
    { urls: 'stun:stun.cloudflare.com:3478' },
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
];

interface CustomFetchResponse {
    ok: boolean;
    status: number;
    origin: TransportOrigin;
    finalUrl?: string;
    json(): Promise<unknown>;
    text(): Promise<string>;
}

interface CustomFetchConfig {
    allowProxyFallback: boolean;
    enableUdp?: boolean;
    signal?: AbortSignal;
}

function isAbortError(err: unknown): boolean {
    if (err instanceof DOMException && err.name === 'AbortError') return true;
    return err instanceof Error && err.name === 'AbortError';
}

const doProxyFetch = async (
    url: string,
    options: RequestInit = {},
    signal?: AbortSignal
): Promise<CustomFetchResponse> => {
    const res = await fetch('/api/proxy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            url,
            method: options.method || 'GET',
        }),
        signal,
    });

    const contentType = res.headers.get('content-type') || '';
    let proxyData: { status?: number; data?: string; error?: string; finalUrl?: string };
    try {
        if (!contentType.includes('application/json')) {
            throw new Error(
                res.status === 404
                    ? 'Proxy endpoint unavailable (static deployment).'
                    : `Proxy returned non-JSON response (HTTP ${res.status}).`
            );
        }
        proxyData = (await res.json()) as { status?: number; data?: string; error?: string; finalUrl?: string };
    } catch (err) {
        if (err instanceof Error && err.message.startsWith('Proxy ')) {
            throw err;
        }
        throw new Error(`HTTP ${res.status}: Proxy endpoint unreachable or unavailable.`);
    }

    if (!res.ok) {
        const prefix = res.status === 403 ? 'Proxy Policy Blocked' : 'Proxy Error';
        throw new Error(`${prefix} (HTTP ${res.status}): ${proxyData.error || res.statusText}`);
    }

    const upstreamStatus = typeof proxyData.status === 'number' ? proxyData.status : 0;
    const rawBody = typeof proxyData.data === 'string' ? proxyData.data : '';

    return {
        ok: upstreamStatus >= 200 && upstreamStatus < 300,
        status: upstreamStatus,
        origin: 'proxy',
        finalUrl: proxyData.finalUrl,
        json: async () => {
            try {
                return JSON.parse(rawBody);
            } catch {
                throw new Error('Unable to parse JSON response from proxy.');
            }
        },
        text: async () => rawBody,
    };
};

const doUserscriptFetch = (
    targetUrl: string,
    opts: RequestInit = {},
    signal?: AbortSignal
): Promise<CustomFetchResponse> => {
    return new Promise((resolve, reject) => {
        if (signal?.aborted) {
            reject(new DOMException('Aborted', 'AbortError'));
            return;
        }

        const requestId = Math.random().toString(36).substring(2, 11);

        const cleanup = () => {
            window.removeEventListener('CORS_REQUEST_RECEIVE_' + requestId, handleResponse);
            signal?.removeEventListener('abort', handleAbort);
            clearTimeout(timeoutId);
        };

        const handleAbort = () => {
            cleanup();
            reject(new DOMException('Aborted', 'AbortError'));
        };

        const handleResponse = (e: Event) => {
            const customEvent = e as CustomEvent<{
                success?: boolean;
                status?: number;
                responseText?: string;
                error?: string;
            }>;
            if (customEvent.detail) {
                cleanup();
                if (customEvent.detail.success) {
                    const status = typeof customEvent.detail.status === 'number' ? customEvent.detail.status : 200;
                    const responseText = customEvent.detail.responseText || '';
                    resolve({
                        ok: status >= 200 && status < 300,
                        status,
                        origin: 'userscript',
                        json: async () => {
                            try {
                                return JSON.parse(responseText);
                            } catch {
                                throw new Error('Unable to parse JSON response.');
                            }
                        },
                        text: async () => responseText,
                    });
                } else {
                    reject(new Error(customEvent.detail.error || 'Userscript fetch failed'));
                }
            }
        };

        const timeoutId = setTimeout(() => {
            cleanup();
            reject(new Error('Userscript request timeout'));
        }, 5000);

        window.addEventListener('CORS_REQUEST_RECEIVE_' + requestId, handleResponse);
        signal?.addEventListener('abort', handleAbort, { once: true });

        const cleanHeaders: Record<string, string> = {};
        if (opts.headers) {
            if (opts.headers instanceof Headers) {
                opts.headers.forEach((v, k) => {
                    cleanHeaders[k] = v;
                });
            } else if (Array.isArray(opts.headers)) {
                opts.headers.forEach(([k, v]) => {
                    cleanHeaders[k] = v;
                });
            } else {
                Object.assign(cleanHeaders, opts.headers);
            }
        }

        window.dispatchEvent(
            new CustomEvent('CORS_REQUEST_SEND', {
                detail: {
                    id: requestId,
                    url: targetUrl,
                    method: opts.method || 'GET',
                    headers: cleanHeaders,
                    data: opts.body || null,
                },
            })
        );
    });
};

const customFetch = async (
    url: string,
    config: CustomFetchConfig,
    options: RequestInit = {}
): Promise<CustomFetchResponse> => {
    const { allowProxyFallback, enableUdp = false, signal } = config;
    const useUserscript = typeof window !== 'undefined' && localStorage.getItem('use_userscript') === 'true';

    if (useUserscript) {
        try {
            return await doUserscriptFetch(url, options, signal);
        } catch (err) {
            if (isAbortError(err)) throw err;
            console.warn('Tampermonkey CORS Bypass failed or timed out. Falling back...', err);
        }
    }

    if (allowProxyFallback && enableUdp) {
        return doProxyFetch(url, options, signal);
    }

    try {
        const response = await fetch(url, { ...options, signal });
        return {
            ok: response.ok,
            status: response.status,
            origin: 'direct',
            finalUrl: response.url || undefined,
            json: () => response.json(),
            text: () => response.text(),
        };
    } catch (err: unknown) {
        if (isAbortError(err)) throw err;
        const errorName = err instanceof Error ? err.name : '';
        const errorMessage = err instanceof Error ? err.message : '';
        const looksLikeNetworkOrCorsError =
            errorMessage === 'Failed to fetch' ||
            errorMessage.includes('NetworkError') ||
            errorName === 'TypeError';

        if (allowProxyFallback && looksLikeNetworkOrCorsError) {
            console.warn(`Direct fetch failed for ${url}, falling back to server proxy...`);
            return doProxyFetch(url, options, signal);
        }
        throw err;
    }
};

function parseAsnValue(rawAsn: unknown): number | undefined {
    if (typeof rawAsn === 'number' && Number.isFinite(rawAsn)) return rawAsn;
    if (typeof rawAsn === 'string') {
        const digits = rawAsn.replace(/^AS/i, '').trim();
        const parsed = Number.parseInt(digits, 10);
        if (Number.isFinite(parsed)) return parsed;
    }
    return undefined;
}

export const fetchIpInfoFromSource = async (
    source: string,
    enableUdp: boolean = false,
    signal?: AbortSignal
): Promise<IpInfo> => {
    try {
        const cfg: CustomFetchConfig = { allowProxyFallback: true, enableUdp, signal };

        if (source === 'ippure') {
            const res = await customFetch('https://my.ippure.com/v1/info', cfg, { referrerPolicy: 'no-referrer' });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const json = (await res.json()) as Record<string, unknown>;
            return {
                ip: json.ip as string,
                success: true,
                type: 'IPv4/IPv6',
                country: json.country as string,
                countryCode: json.countryCode as string,
                region: json.region as string,
                regionCode: json.regionCode as string,
                city: json.city as string,
                isp: json.asOrganization as string,
                asn: parseAsnValue(json.asn),
                timezone: json.timezone as string,
                longitude: json.longitude !== undefined ? String(json.longitude) : undefined,
                latitude: json.latitude !== undefined ? String(json.latitude) : undefined,
                postalCode: json.postalCode as string,
                fraudScore: json.fraudScore as number,
                isResidential: json.isResidential as boolean,
                isBroadcast: json.isBroadcast as boolean,
                userAgent: json.userAgent as string,
                origin: res.origin,
                httpStatus: res.status,
            };
        } else if (source === 'ipwhois') {
            const res = await customFetch('https://ipwho.is/', cfg, { referrerPolicy: 'no-referrer' });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const json = (await res.json()) as Record<string, unknown>;
            if (json.success === false && json.message) throw new Error(json.message as string);
            const connection = json.connection as Record<string, unknown> | undefined;
            const timezone = json.timezone as Record<string, unknown> | undefined;
            return {
                ip: json.ip as string,
                success: true,
                type: (json.type as string) || 'IPv4',
                continent: json.continent as string,
                country: json.country as string,
                countryCode: json.country_code as string,
                region: json.region as string,
                regionCode: json.region_code as string,
                city: json.city as string,
                isp: (connection?.org || connection?.isp) as string,
                asn: parseAsnValue(connection?.asn),
                timezone: (timezone?.id || (typeof json.timezone === 'string' ? json.timezone : undefined)) as string,
                longitude: json.longitude !== undefined ? String(json.longitude) : undefined,
                latitude: json.latitude !== undefined ? String(json.latitude) : undefined,
                postalCode: json.postal as string,
                userAgent: json.userAgent as string,
                origin: res.origin,
                httpStatus: res.status,
            };
        } else if (source === 'ipapi') {
            const res = await customFetch('https://ipapi.co/json/', cfg, { referrerPolicy: 'no-referrer' });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const json = (await res.json()) as Record<string, unknown>;
            if (json.error) throw new Error((json.reason as string) || 'API Error');
            return {
                ip: json.ip as string,
                success: true,
                type: (json.version as string) || 'IPv4',
                continent: json.continent_code as string,
                country: json.country_name as string,
                countryCode: (json.country_code || json.country) as string,
                region: json.region as string,
                regionCode: json.region_code as string,
                city: json.city as string,
                isp: json.org as string,
                asn: parseAsnValue(json.asn),
                timezone: json.timezone as string,
                postalCode: json.postal as string,
                longitude: json.longitude !== undefined ? String(json.longitude) : undefined,
                latitude: json.latitude !== undefined ? String(json.latitude) : undefined,
                origin: res.origin,
                httpStatus: res.status,
            };
        } else if (source === 'cloudflare') {
            const res = await customFetch('https://www.cloudflare.com/cdn-cgi/trace', cfg);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const text: string = await res.text();
            const lines: string[] = text.split('\n');
            const ipLine = lines.find((l: string) => l.startsWith('ip='));
            const ip = ipLine ? ipLine.split('=')[1]?.trim() : 'Unknown';
            const locLine = lines.find((l: string) => l.startsWith('loc='));
            const loc = locLine ? locLine.split('=')[1]?.trim() : '';
            return {
                ip,
                success: true,
                type: 'IPv4',
                country: loc,
                countryCode: loc || undefined,
                isp: 'Cloudflare Trace',
                origin: res.origin,
                httpStatus: res.status,
            };
        } else {
            const res = await customFetch('https://api.ipify.org?format=json', cfg);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const json = (await res.json()) as Record<string, unknown>;
            return {
                ip: json.ip as string,
                success: true,
                type: 'IPv4',
                isp: 'Ipify',
                origin: res.origin,
                httpStatus: res.status,
            };
        }
    } catch (e: unknown) {
        if (isAbortError(e)) {
            return { error: 'ABORTED' };
        }
        const message = e instanceof Error ? e.message : 'Detection failed. Check network or AdBlock.';
        console.error('IP fetch failed', e);
        return { error: message };
    }
};

// Strictly client-origin only: never route IPv6 checks through the server proxy.
export const detectIpv6 = async (
    source: string,
    _enableUdp: boolean = false,
    externalSignal?: AbortSignal
): Promise<Ipv6CheckResult> => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);
    const onExternalAbort = () => controller.abort();
    externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

    try {
        let url = 'https://api6.ipify.org?format=json';
        if (source === 'seeip') url = 'https://ip6.seeip.org/json';
        if (source === 'icanhazip') url = 'https://ipv6.icanhazip.com';

        const res = await customFetch(
            url,
            { allowProxyFallback: false, enableUdp: false, signal: controller.signal },
            { signal: controller.signal, mode: 'cors' }
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);

        let ip = '';
        if (source === 'icanhazip') {
            ip = (await res.text()).trim();
        } else {
            const data = (await res.json()) as Record<string, unknown>;
            ip = typeof data.ip === 'string' ? data.ip.trim() : '';
        }

        if (!ip || !ip.includes(':')) {
            return { status: 'unsupported', origin: res.origin, error: 'Non-IPv6 address returned' };
        }

        return { status: 'supported', ip, origin: res.origin };
    } catch (err: unknown) {
        if (externalSignal?.aborted) {
            return { status: 'aborted', origin: 'direct' };
        }
        const msg = err instanceof Error ? err.message : 'IPv6 unreachable';
        return { status: 'unsupported', origin: 'direct', error: msg };
    } finally {
        clearTimeout(timeoutId);
        externalSignal?.removeEventListener('abort', onExternalAbort);
    }
};

export interface WebRTCScanOptions {
    iceServers?: RTCIceServer[];
    timeoutMs?: number;
    signal?: AbortSignal;
}

export const runWebRTCScan = (
    onCandidate: (c: WebRTCCandidate) => void,
    options: WebRTCScanOptions = {}
): Promise<void> => {
    const {
        iceServers = [...DEFAULT_STUN_SERVERS],
        timeoutMs = 3500,
        signal,
    } = options;

    return new Promise((resolve) => {
        if (signal?.aborted) {
            resolve();
            return;
        }

        let pc: RTCPeerConnection | null = null;
        let settled = false;
        let timerId: ReturnType<typeof setTimeout> | null = null;

        const finish = () => {
            if (settled) return;
            settled = true;
            if (timerId !== null) {
                clearTimeout(timerId);
                timerId = null;
            }
            signal?.removeEventListener('abort', finish);
            if (pc) {
                try {
                    pc.onicecandidate = null;
                    pc.onicegatheringstatechange = null;
                    pc.close();
                } catch {
                    // ignore close error
                }
                pc = null;
            }
            resolve();
        };

        try {
            pc = new RTCPeerConnection({ iceServers });
            const seen = new Set<string>();

            pc.onicecandidate = (e) => {
                if (!e.candidate) {
                    finish();
                    return;
                }
                const c = e.candidate;
                const parsed = parseIceCandidateString(c.candidate, {
                    address: c.address,
                    port: c.port,
                    protocol: c.protocol,
                    type: c.type,
                });
                if (parsed && !seen.has(parsed.id)) {
                    seen.add(parsed.id);
                    onCandidate(parsed);
                }
            };

            pc.onicegatheringstatechange = () => {
                if (pc && pc.iceGatheringState === 'complete') {
                    finish();
                }
            };

            signal?.addEventListener('abort', finish, { once: true });
            timerId = setTimeout(finish, timeoutMs);

            pc.createDataChannel('bs-probe');
            pc.createOffer()
                .then((offer) => {
                    if (!pc || settled) return;
                    return pc.setLocalDescription(offer);
                })
                .catch(() => {
                    finish();
                });
        } catch (e: unknown) {
            console.error('WebRTC Error', e);
            finish();
        }
    });
};

// Strictly client-origin only: DNS resolver detection must reflect the user's browser resolver, never the server proxy.
export const detectDns = async (
    _enableUdp: boolean = false,
    signal?: AbortSignal
): Promise<DnsInfo | null> => {
    try {
        const res = await customFetch(
            'https://edns.ip-api.com/json',
            { allowProxyFallback: false, enableUdp: false, signal },
            { referrerPolicy: 'no-referrer' }
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as { dns?: { ip?: string; geo?: string } } | undefined;

        if (data && data.dns && data.dns.ip) {
            return {
                ip: data.dns.ip,
                geo: data.dns.geo || 'Unknown',
                origin: res.origin,
            };
        }
        return null;
    } catch (err) {
        if (isAbortError(err)) throw err;
        throw new Error('Failed to detect client DNS resolver (blocked by AdBlock, CORS, or network)');
    }
};

export const detectProtocols = async (signal?: AbortSignal): Promise<ProtocolSupportResult> => {
    const testH2 = 'https://www.google.com/generate_204';
    const testH3 = 'https://www.cloudflare.com/cdn-cgi/trace';

    try {
        const [h2Settled, h3Settled] = await Promise.allSettled([
            fetch(testH2, { mode: 'no-cors', cache: 'no-store', signal }),
            fetch(testH3, { mode: 'no-cors', cache: 'no-store', signal }),
        ]);

        if (signal?.aborted) {
            return {
                h2: { status: 'error', rawProtocol: 'aborted' },
                h3: { status: 'error', rawProtocol: 'aborted' },
            };
        }

        await new Promise((r) => setTimeout(r, 250));

        const getNextHop = (url: string): string | undefined => {
            const entries = performance.getEntriesByName(url) as PerformanceResourceTiming[];
            if (entries.length > 0) {
                return entries[entries.length - 1]?.nextHopProtocol;
            }
            return undefined;
        };

        return {
            h2: classifyProtocolResult(getNextHop(testH2), h2Settled.status === 'fulfilled', 'h2'),
            h3: classifyProtocolResult(getNextHop(testH3), h3Settled.status === 'fulfilled', 'h3'),
        };
    } catch {
        return {
            h2: { status: 'error', rawProtocol: 'error' },
            h3: { status: 'error', rawProtocol: 'error' },
        };
    }
};

export const probeUrlConnectivity = async (
    rawInputUrl: string,
    enableUdp: boolean = false,
    signal?: AbortSignal
): Promise<ConnectivityResult> => {
    let urlToTest = rawInputUrl.trim();
    if (!/^https?:\/\//i.test(urlToTest)) {
        urlToTest = `https://${urlToTest}`;
    }

    const start = performance.now();
    try {
        if (enableUdp) {
            const proxyRes = await doProxyFetch(urlToTest, { method: 'HEAD' }, signal);
            const latency = Math.round(performance.now() - start);
            if (!proxyRes.ok) {
                return {
                    status: 'error',
                    code: proxyRes.status,
                    latency,
                    origin: 'proxy',
                    finalUrl: proxyRes.finalUrl,
                    error: `HTTP ${proxyRes.status}`,
                };
            }
            return {
                status: 'success',
                code: proxyRes.status,
                latency,
                origin: 'proxy',
                finalUrl: proxyRes.finalUrl,
            };
        }

        const directRes = await fetch(urlToTest, { method: 'HEAD', mode: 'no-cors', cache: 'no-store', signal });
        const latency = Math.round(performance.now() - start);
        if (directRes.type === 'opaque' || directRes.status === 0) {
            return {
                status: 'opaque',
                latency,
                origin: 'direct',
            };
        }
        return {
            status: directRes.ok ? 'success' : 'error',
            code: directRes.status,
            latency,
            origin: 'direct',
            error: directRes.ok ? undefined : `HTTP ${directRes.status}`,
        };
    } catch (err: unknown) {
        if (isAbortError(err)) {
            return { status: 'error', origin: enableUdp ? 'proxy' : 'direct', error: 'ABORTED' };
        }
        const message = err instanceof Error ? err.message : 'Network error';
        const isPolicyBlocked = message.includes('Proxy Policy Blocked') || message.includes('HTTP 403');
        return {
            status: isPolicyBlocked ? 'blocked' : 'error',
            origin: enableUdp ? 'proxy' : 'direct',
            error: message,
        };
    }
};

export const probeCdnEndpoint = async (
    url: string,
    enableUdp: boolean = false,
    signal?: AbortSignal
): Promise<{ ok: boolean; latency?: number; httpCode?: number; origin: TransportOrigin; error?: string }> => {
    const start = performance.now();
    try {
        if (enableUdp) {
            const proxyRes = await doProxyFetch(url, { method: 'HEAD' }, signal);
            const latency = Math.round(performance.now() - start);
            return {
                ok: proxyRes.ok,
                latency,
                httpCode: proxyRes.status,
                origin: 'proxy',
                error: proxyRes.ok ? undefined : `HTTP ${proxyRes.status}`,
            };
        }

        const res = await fetch(url, { method: 'HEAD', cache: 'no-store', mode: 'no-cors', signal });
        const latency = Math.round(performance.now() - start);
        const httpCode = res.status > 0 ? res.status : undefined;
        const ok = res.type === 'opaque' || res.ok;
        return {
            ok,
            latency,
            httpCode,
            origin: 'direct',
            error: ok ? undefined : `HTTP ${res.status}`,
        };
    } catch (err: unknown) {
        if (isAbortError(err)) {
            return { ok: false, origin: enableUdp ? 'proxy' : 'direct', error: 'ABORTED' };
        }
        return {
            ok: false,
            origin: enableUdp ? 'proxy' : 'direct',
            error: err instanceof Error ? err.message : 'Network error',
        };
    }
};
