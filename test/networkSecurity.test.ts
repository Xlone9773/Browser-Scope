import { describe, it, expect } from 'vitest';
import {
    isBlockedIpv4,
    isBlockedIpv6,
    isBlockedIpAddress,
    validateProxyTargetUrl,
} from '../utils/ipClassification';
import { assertSafeOutboundTarget } from '../utils/networkSecurity';

describe('networkSecurity outbound target guard', () => {
    describe('IPv4 range blocking', () => {
        it('blocks loopback, private RFC1918, CGNAT, and cloud metadata IPs', () => {
            expect(isBlockedIpv4('127.0.0.1')).toBe(true);
            expect(isBlockedIpv4('127.255.255.254')).toBe(true);
            expect(isBlockedIpv4('10.0.0.1')).toBe(true);
            expect(isBlockedIpv4('172.16.0.1')).toBe(true);
            expect(isBlockedIpv4('172.31.255.254')).toBe(true);
            expect(isBlockedIpv4('192.168.1.1')).toBe(true);
            expect(isBlockedIpv4('169.254.169.254')).toBe(true);
            expect(isBlockedIpv4('100.64.0.1')).toBe(true);
            expect(isBlockedIpv4('0.0.0.0')).toBe(true);
            expect(isBlockedIpv4('224.0.0.1')).toBe(true);
            expect(isBlockedIpv4('255.255.255.255')).toBe(true);
        });

        it('allows public unicast IPv4 addresses', () => {
            expect(isBlockedIpv4('1.1.1.1')).toBe(false);
            expect(isBlockedIpv4('8.8.8.8')).toBe(false);
            expect(isBlockedIpv4('172.32.0.1')).toBe(false);
            expect(isBlockedIpv4('192.169.0.1')).toBe(false);
            expect(isBlockedIpv4('104.16.132.229')).toBe(false);
        });
    });

    describe('IPv6 range blocking', () => {
        it('blocks loopback, ULA, link-local, and IPv4-mapped private IPv6', () => {
            expect(isBlockedIpv6('::1')).toBe(true);
            expect(isBlockedIpv6('::')).toBe(true);
            expect(isBlockedIpv6('fc00::1')).toBe(true);
            expect(isBlockedIpv6('fd12:3456:789a::1')).toBe(true);
            expect(isBlockedIpv6('fe80::1')).toBe(true);
            expect(isBlockedIpv6('fe80::1%eth0')).toBe(true);
            expect(isBlockedIpv6('::ffff:127.0.0.1')).toBe(true);
            expect(isBlockedIpv6('::ffff:169.254.169.254')).toBe(true);
            expect(isBlockedIpv6('::ffff:7f00:1')).toBe(true);
            expect(isBlockedIpv6('64:ff9b::10.0.0.1')).toBe(true);
            expect(isBlockedIpAddress('[::1]')).toBe(true);
        });

        it('allows public unicast IPv6 addresses', () => {
            expect(isBlockedIpv6('2606:4700:4700::1111')).toBe(false);
            expect(isBlockedIpv6('2001:4860:4860::8888')).toBe(false);
            expect(isBlockedIpv6('::ffff:1.1.1.1')).toBe(false);
        });
    });

    describe('URL syntax & hostname validation', () => {
        it('rejects non-HTTP(S) schemes, credentials, localhost, and internal hostnames', () => {
            expect(validateProxyTargetUrl('file:///etc/passwd').valid).toBe(false);
            expect(validateProxyTargetUrl('ftp://example.com/file').valid).toBe(false);
            expect(validateProxyTargetUrl('javascript:alert(1)').valid).toBe(false);
            expect(validateProxyTargetUrl('https://user:pass@example.com').valid).toBe(false);
            expect(validateProxyTargetUrl('http://localhost:3000/api/health').valid).toBe(false);
            expect(validateProxyTargetUrl('http://api.localhost/test').valid).toBe(false);
            expect(validateProxyTargetUrl('http://metadata.google.internal/computeMetadata/v1/').valid).toBe(false);
            expect(validateProxyTargetUrl('http://printer.local/').valid).toBe(false);
            expect(validateProxyTargetUrl('http://redis/').valid).toBe(false);
            expect(validateProxyTargetUrl('http://169.254.169.254/latest/meta-data/').valid).toBe(false);
            expect(validateProxyTargetUrl('http://[::1]:3000/').valid).toBe(false);
        });

        it('accepts valid public HTTPS and HTTP URLs', () => {
            const res = validateProxyTargetUrl('https://example.com/path?a=1');
            expect(res.valid).toBe(true);
            expect(res.url?.hostname).toBe('example.com');
        });
    });

    describe('DNS-resolved outbound target verification', () => {
        it('blocks domains that resolve to private or loopback IPs (DNS rebinding guard)', async () => {
            const res = await assertSafeOutboundTarget('https://rebind.example.com/secret', async () => [
                { address: '93.184.216.34', family: 4 },
                { address: '127.0.0.1', family: 4 },
            ]);
            expect(res.allowed).toBe(false);
            expect(res.status).toBe(403);
        });

        it('allows domains resolving exclusively to public IPs', async () => {
            const res = await assertSafeOutboundTarget('https://example.com/status', async () => [
                { address: '93.184.216.34', family: 4 },
                { address: '2606:2800:220:1:248:1893:25c8:1946', family: 6 },
            ]);
            expect(res.allowed).toBe(true);
            expect(res.status).toBe(200);
        });
    });
});
