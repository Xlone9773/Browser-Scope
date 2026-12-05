import dns from 'node:dns';
import net from 'node:net';
import {
    isBlockedIpAddress,
    stripIpv6Brackets,
    validateProxyTargetUrl,
} from './ipClassification';

export {
    isBlockedIpv4,
    isBlockedIpv6,
    isBlockedIpAddress,
    validateProxyTargetUrl,
} from './ipClassification';

export interface SafeOutboundCheckResult {
    allowed: boolean;
    status: number;
    url?: URL;
    resolvedIps?: string[];
    error?: string;
}

export type LookupAddress = { address: string; family: number };
export type DnsLookupFn = (hostname: string) => Promise<LookupAddress[]>;

const defaultDnsLookup: DnsLookupFn = async (hostname: string) => {
    const records = await dns.promises.lookup(hostname, { all: true, verbatim: true });
    return records.map((r) => ({ address: r.address, family: r.family }));
};

export async function assertSafeOutboundTarget(
    rawUrl: string,
    lookupFn: DnsLookupFn = defaultDnsLookup
): Promise<SafeOutboundCheckResult> {
    const validation = validateProxyTargetUrl(rawUrl);
    if (!validation.valid || !validation.url) {
        return {
            allowed: false,
            status: 403,
            error: validation.reason || 'Blocked target URL.'
        };
    }

    const hostname = stripIpv6Brackets(validation.url.hostname.toLowerCase().replace(/\.+$/, ''));
    const ipVersion = net.isIP(hostname);
    if (ipVersion === 4 || ipVersion === 6) {
        if (isBlockedIpAddress(hostname)) {
            return {
                allowed: false,
                status: 403,
                error: 'Blocked: private or reserved IP address.'
            };
        }
        return {
            allowed: true,
            status: 200,
            url: validation.url,
            resolvedIps: [hostname]
        };
    }

    try {
        const records = await lookupFn(hostname);
        if (!records || records.length === 0) {
            return {
                allowed: false,
                status: 502,
                error: 'Failed to resolve target hostname.'
            };
        }

        const resolvedIps = records.map((r) => r.address);
        if (resolvedIps.some((ip) => isBlockedIpAddress(ip))) {
            return {
                allowed: false,
                status: 403,
                error: 'Blocked: target hostname resolves to a private or restricted IP address.'
            };
        }

        return {
            allowed: true,
            status: 200,
            url: validation.url,
            resolvedIps
        };
    } catch {
        return {
            allowed: false,
            status: 502,
            error: 'DNS lookup failed for target hostname.'
        };
    }
}
