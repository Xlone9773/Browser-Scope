import fs from 'fs';
import os from 'os';
import path from 'path';
import zlib from 'zlib';
import { describe, expect, it } from 'vitest';
import {
  analyzeDistDirectory,
  buildBuildSummary,
  buildLintSummary,
  buildTestSummary,
} from '../lib/ciSummary';

describe('CI summary generator library', () => {
  describe('buildLintSummary', () => {
    it('passes only when Oxlint, ESLint, and tsc all have zero errors and zero warnings', () => {
      const result = buildLintSummary({
        oxlintRaw: JSON.stringify({ diagnostics: [], number_of_files: 284, number_of_rules: 95 }),
        eslintRaw: JSON.stringify([{ filePath: '/repo/App.tsx', messages: [] }]),
        tscRaw: '',
        cwd: '/repo',
      });

      expect(result.passed).toBe(true);
      expect(result.oxlintErrors).toBe(0);
      expect(result.oxlintWarnings).toBe(0);
      expect(result.eslintErrors).toBe(0);
      expect(result.eslintWarnings).toBe(0);
      expect(result.tscErrors).toBe(0);
      expect(result.markdown).toContain('All static checks passed with zero errors and zero warnings');
    });

    it('fails and emits annotations when Oxlint warnings, ESLint warnings, or tsc errors exist', () => {
      const result = buildLintSummary({
        oxlintRaw: JSON.stringify({
          number_of_files: 10,
          diagnostics: [
            {
              message: 'Redundant return statement',
              code: 'eslint(no-useless-return)',
              severity: 'warning',
              filename: '/repo/utils/demo.ts',
              labels: [{ span: { line: 12, column: 3 } }],
            },
          ],
        }),
        eslintRaw: JSON.stringify([
          {
            filePath: '/repo/components/Demo.tsx',
            messages: [
              {
                ruleId: 'react-hooks/exhaustive-deps',
                severity: 1,
                message: 'Missing dependency',
                line: 20,
                column: 6,
              },
            ],
          },
        ]),
        tscRaw: "/repo/server.ts(42,9): error TS2304: Cannot find name 'foo'.\n",
        cwd: '/repo',
      });

      expect(result.passed).toBe(false);
      expect(result.oxlintWarnings).toBe(1);
      expect(result.eslintWarnings).toBe(1);
      expect(result.tscErrors).toBe(1);
      expect(result.annotations).toHaveLength(3);
      expect(result.annotations[0].file).toBe('utils/demo.ts');
      expect(result.annotations[2].title).toBe('TypeScript [TS2304]');
    });
  });

  describe('buildTestSummary', () => {
    it('enforces strict i18n parity when strictI18n is enabled', () => {
      const translations = {
        en: { nav: { home: 'Home', about: 'About' } },
        'zh-CN': { nav: { home: '首页' } },
      };
      const languageNames = { en: 'English', 'zh-CN': '简体中文' };
      const testResultsRaw = JSON.stringify({
        numTotalTests: 10,
        numPassedTests: 10,
        numFailedTests: 0,
        numTotalTestSuites: 2,
        numPassedTestSuites: 2,
        numFailedTestSuites: 0,
      });

      const relaxed = buildTestSummary({
        testResultsRaw,
        status: 'success',
        translations,
        languageNames,
        strictI18n: false,
      });
      expect(relaxed.passed).toBe(true);
      expect(relaxed.locales[0].missingKeys).toEqual(['nav.about']);

      const strict = buildTestSummary({
        testResultsRaw,
        status: 'success',
        translations,
        languageNames,
        strictI18n: true,
      });
      expect(strict.passed).toBe(false);
      expect(strict.markdown).toContain('Strict i18n Gate Failed');
    });
  });

  describe('analyzeDistDirectory & buildBuildSummary', () => {
    it('computes real gzip bytes while skipping .map, .gz, and .br sidecar files', () => {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bs-dist-test-'));
      try {
        const jsContent = Buffer.from('console.log("hello world");'.repeat(120), 'utf8');
        const jsPath = path.join(tmpDir, 'assets', 'index.js');
        fs.mkdirSync(path.dirname(jsPath), { recursive: true });
        fs.writeFileSync(jsPath, jsContent);
        fs.writeFileSync(`${jsPath}.map`, '{"version":3}');
        fs.writeFileSync(`${jsPath}.gz`, zlib.gzipSync(jsContent));
        fs.writeFileSync(`${jsPath}.br`, Buffer.from('brotli-stub'));

        const analysis = analyzeDistDirectory(tmpDir);
        expect(analysis).not.toBeNull();
        expect(analysis?.assets).toHaveLength(1);
        expect(analysis?.assets[0].rawBytes).toBe(jsContent.length);
        expect(analysis?.assets[0].gzipBytes).toBe(zlib.gzipSync(jsContent).length);
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    });

    it('detects ENOLOCK audit errors instead of reporting a false green 0-vulnerability pass', () => {
      const summary = buildBuildSummary({
        status: 'success',
        auditRaw: JSON.stringify({
          error: {
            code: 'ENOLOCK',
            summary: 'loadVirtual requires existing shrinkwrap file',
          },
        }),
        smokeRaw: JSON.stringify({
          passed: true,
          port: 4321,
          healthStatus: 200,
          rootStatus: 200,
          latencyMs: 85,
        }),
      });

      expect(summary.passed).toBe(false);
      expect(summary.markdown).toContain('Security Audit Incomplete');
      expect(summary.markdown).toContain('ENOLOCK');
      expect(summary.markdown).toContain('Server bundle booted cleanly');
    });

    it('fails build summary when server smoke test fails', () => {
      const summary = buildBuildSummary({
        status: 'success',
        smokeRaw: JSON.stringify({
          passed: false,
          error: 'Health endpoint returned HTTP 500',
        }),
      });

      expect(summary.passed).toBe(false);
      expect(summary.markdown).toContain('Server smoke verification failed');
    });
  });
});
