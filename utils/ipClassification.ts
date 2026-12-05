const BLOCKED_HOSTNAMES = new Set([
    'localhost',
    'localhost.localdomain',
    'ip6-localhost',
    'ip6-loopback',
    'metadata.google.internal',
    'metadata',
    'instance-data',
]);

const MAX_PROXY_URL_LENGTH = 2048;

export interface ProxyTargetValidationResult {
    valid: boolean;
    url?: URL;
    reason?: string;
}

export function parseIpv4ToUint32(ip: string): number | null {
    const parts = ip.trim().split('.');
    if (parts.length !== 4) return null;
    let acc = 0;
    for (const part of parts) {
        if (!/^\d{1,3}$/.test(part)) return null;
        if (part.length > 1 && part.startsWith('0')) return null;
        const octet = Number(part);
        if (!Number.isInteger(octet) || octet < 0 || octet > 255) return null;
        acc = ((acc << 8) | octet) >>> 0;
    }
    return acc;
}

function inIpv4Cidr(ipInt: number, baseIp: string, prefixLen: number): boolean {
    const baseInt = parseIpv4ToUint32(baseIp);
    if (baseInt === null) return false;
    const mask = prefixLen === 0 ? 0 : (0xffffffff << (32 - prefixLen)) >>> 0;
    return (ipInt & mask) === (baseInt & mask);
}

const BLOCKED_IPV4_CIDRS: ReadonlyArray<readonly [string, number]> = [
    ['0.0.0.0', 8],       // Current / unspecified network
    ['10.0.0.0', 8],      // RFC 1918 private
    ['100.64.0.0', 10],   // RFC 6598 CGNAT / shared address space
    ['127.0.0.0', 8],     // Loopback
    ['169.254.0.0', 16],  // Link-local & cloud metadata (169.254.169.254)
    ['172.16.0.0', 12],   // RFC 1918 private
    ['192.0.0.0', 24],    // IETF protocol assignments
    ['192.0.2.0', 24],    // TEST-NET-1
    ['192.168.0.0', 16],  // RFC 1918 private
    ['198.18.0.0', 15],   // Network interconnect benchmark
    ['198.51.100.0', 24], // TEST-NET-2
    ['203.0.113.0', 24],  // TEST-NET-3
    ['224.0.0.0', 4],     // Multicast
    ['240.0.0.0', 4],     // Reserved & broadcast (255.255.255.255)
];

export function isBlockedIpv4(rawIp: string): boolean {
    const ipInt = parseIpv4ToUint32(rawIp);
    if (ipInt === null) return false;
    return BLOCKED_IPV4_CIDRS.some(([base, prefix]) => inIpv4Cidr(ipInt, base, prefix));
}

export function expandIpv6Groups(rawIp: string): number[] | null {
    let ip = rawIp.trim().toLowerCase();
    if (ip.startsWith('[') && ip.endsWith(']')) {
        ip = ip.slice(1, -1);
    }
    const zoneIdx = ip.indexOf('%');
    if (zoneIdx !== -1) {
        ip = ip.slice(0, zoneIdx);
    }
    if (!ip || !ip.includes(':')) return null;

    const lastColon = ip.lastIndexOf(':');
    const tail = ip.slice(lastColon + 1);
    let ipv4TailGroups: number[] | null = null;
    if (tail.includes('.')) {
        const ipv4Int = parseIpv4ToUint32(tail);
        if (ipv4Int === null) return null;
        ipv4TailGroups = [(ipv4Int >>> 16) & 0xffff, ipv4Int & 0xffff];
        ip = ip.slice(0, lastColon);
        if (ip.endsWith(':')) {
            ip = ip + ':';
        }
    }

    const targetGroupCount = ipv4TailGroups ? 6 : 8;
    const doubleColonSplit = ip.split('::');
    if (doubleColonSplit.length > 2) return null;

    let groups: number[] = [];
    if (doubleColonSplit.length === 2) {
        const leftRaw = doubleColonSplit[0] ? doubleColonSplit[0].split(':') : [];
        const rightRaw = doubleColonSplit[1] ? doubleColonSplit[1].split(':') : [];
        const missing = targetGroupCount - (leftRaw.length + rightRaw.length);
        if (missing < 1) return null;

        const parseHexGroup = (g: string): number | null => {
            if (!/^[0-9a-f]{1,4}$/i.test(g)) return null;
            return parseInt(g, 16);
        };

        for (const g of leftRaw) {
            const parsed = parseHexGroup(g);
            if (parsed === null) return null;
            groups.push(parsed);
        }
        for (let i = 0; i < missing; i++) {
            groups.push(0);
        }
        for (const g of rightRaw) {
            const parsed = parseHexGroup(g);
            if (parsed === null) return null;
            groups.push(parsed);
        }
    } else {
        const parts = ip.split(':');
        if (parts.length !== targetGroupCount) return null;
        for (const g of parts) {
            if (!/^[0-9a-f]{1,4}$/i.test(g)) return null;
            groups.push(parseInt(g, 16));
        }
    }

    if (ipv4TailGroups) {
        groups = [...groups, ...ipv4TailGroups];
    }

    return groups.length === 8 ? groups : null;
}

export function isBlockedIpv6(rawIp: string): boolean {
    const groups = expandIpv6Groups(rawIp);
    if (!groups) return false;

    const allZeroExceptLast = groups.slice(0, 7).every((g) => g === 0);
    if (allZeroExceptLast && (groups[7] === 0 || groups[7] === 1)) {
        return true;
    }

    const isIpv4Mapped =
        groups[0] === 0 &&
        groups[1] === 0 &&
        groups[2] === 0 &&
        groups[3] === 0 &&
        groups[4] === 0 &&
        groups[5] === 0xffff;
    const isNat64 =
        groups[0] === 0x0064 &&
        groups[1] === 0xff9b &&
        ((groups[2] === 0 && groups[3] === 0 && groups[4] === 0 && groups[5] === 0) ||
            groups[2] === 0x0001);

    if (isIpv4Mapped || isNat64 || (groups.slice(0, 6).every((g) => g === 0) && (groups[6] !== 0 || groups[7] > 1))) {
        const ipv4Int = ((groups[6] << 16) | groups[7]) >>> 0;
        const dotted = [
            (ipv4Int >>> 24) & 0xff,
            (ipv4Int >>> 16) & 0xff,
            (ipv4Int >>> 8) & 0xff,
            ipv4Int & 0xff,
        ].join('.');
        if (isBlockedIpv4(dotted)) {
            return true;
        }
    }

    // fc00::/7 (Unique local IPv6 unicast)
    if ((groups[0] & 0xfe00) === 0xfc00) return true;
    // fe80::/10 (Link-local) and fec0::/10 (Deprecated site-local)
    if ((groups[0] & 0xffc0) === 0xfe80 || (groups[0] & 0xffc0) === 0xfec0) return true;
    // ff00::/8 (Multicast)
    if ((groups[0] & 0xff00) === 0xff00) return true;
    // 2001:db8::/32 (Documentation prefix)
    if (groups[0] === 0x2001 && groups[1] === 0x0db8) return true;

    return false;
}

export function isBlockedIpAddress(rawIp: string): boolean {
    const cleaned = rawIp.trim().replace(/^\[|\]$/g, '');
    if (parseIpv4ToUint32(cleaned) !== null) {
        return isBlockedIpv4(cleaned);
    }
    if (cleaned.includes(':')) {
        return isBlockedIpv6(cleaned);
    }
    return false;
}

export function stripIpv6Brackets(hostname: string): string {
    return hostname.startsWith('[') && hostname.endsWith(']')
        ? hostname.slice(1, -1)
        : hostname;
}

export function validateProxyTargetUrl(rawUrl: string): ProxyTargetValidationResult {
    if (typeof rawUrl !== 'string') {
        return { valid: false, reason: 'URL must be a string.' };
    }
    const trimmed = rawUrl.trim();
    if (!trimmed || trimmed.length > MAX_PROXY_URL_LENGTH) {
        return { valid: false, reason: 'URL is empty or exceeds maximum length.' };
    }

    let parsed: URL;
    try {
        parsed = new URL(trimmed);
    } catch {
        return { valid: false, reason: 'Invalid URL format.' };
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return { valid: false, reason: 'Only http and https protocols are allowed.' };
    }

    if (parsed.username || parsed.password) {
        return { valid: false, reason: 'Credentials inside URL are not allowed.' };
    }

    const hostname = stripIpv6Brackets(parsed.hostname.toLowerCase().replace(/\.+$/, ''));
    if (!hostname) {
        return { valid: false, reason: 'URL hostname is missing.' };
    }

    if (
        BLOCKED_HOSTNAMES.has(hostname) ||
        hostname.endsWith('.localhost') ||
        hostname.endsWith('.local') ||
        hostname.endsWith('.internal') ||
        hostname.endsWith('.arpa')
    ) {
        return { valid: false, reason: 'Local or internal hostnames are blocked.' };
    }

    if (parseIpv4ToUint32(hostname) !== null || hostname.includes(':')) {
        if (isBlockedIpAddress(hostname)) {
            return { valid: false, reason: 'Private, loopback, or link-local IP addresses are blocked.' };
        }
    } else if (!hostname.includes('.')) {
        return { valid: false, reason: 'Single-label internal hostnames are blocked.' };
    }

    return { valid: true, url: parsed };
}
