import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

export interface EslintMessage {
  ruleId: string | null;
  severity: number;
  message: string;
  line: number;
  column: number;
}

export interface EslintFileResult {
  filePath: string;
  messages?: EslintMessage[];
}

export interface OxlintLabel {
  span?: {
    line?: number;
    column?: number;
  };
}

export interface OxlintDiagnostic {
  message?: string;
  code?: string;
  severity?: string;
  filename?: string;
  labels?: OxlintLabel[];
}

export interface OxlintReportJson {
  diagnostics?: OxlintDiagnostic[];
  number_of_files?: number;
  number_of_rules?: number;
}

export interface AnnotationEntry {
  level: 'error' | 'warning';
  file: string;
  line: number;
  col: number;
  title: string;
  message: string;
}

export interface LintSummaryInput {
  oxlintRaw?: string;
  eslintRaw?: string;
  tscRaw?: string;
  cwd?: string;
}

export interface LintSummaryResult {
  markdown: string;
  annotations: AnnotationEntry[];
  oxlintErrors: number;
  oxlintWarnings: number;
  eslintErrors: number;
  eslintWarnings: number;
  tscErrors: number;
  passed: boolean;
}

export interface VitestAssertionResult {
  status: string;
  ancestorTitles: string[];
  title: string;
}

export interface VitestSuiteResult {
  name: string;
  status: string;
  assertionResults?: VitestAssertionResult[];
}

export interface VitestReportJson {
  numTotalTests?: number;
  numPassedTests?: number;
  numFailedTests?: number;
  numTotalTestSuites?: number;
  numPassedTestSuites?: number;
  numFailedTestSuites?: number;
  startTime?: number;
  testResults?: VitestSuiteResult[];
}

export interface LocaleAuditEntry {
  code: string;
  name: string;
  totalRefKeys: number;
  translatedCount: number;
  missingKeys: string[];
  extraKeys: string[];
}

export interface TestSummaryInput {
  testResultsRaw?: string;
  status: string;
  translations: Record<string, unknown>;
  languageNames: Record<string, string>;
  strictI18n?: boolean;
}

export interface TestSummaryResult {
  markdown: string;
  passed: boolean;
  locales: LocaleAuditEntry[];
}

export interface SmokeReportJson {
  passed: boolean;
  port?: number;
  healthStatus?: number;
  rootStatus?: number;
  latencyMs?: number;
  checks?: {
    healthOk: boolean;
    htmlServed: boolean;
    securityHeadersOk: boolean;
  };
  error?: string;
}

export interface AuditViaAdvisory {
  title?: string;
  url?: string;
  range?: string;
  severity?: string;
}

export interface AuditFixTarget {
  name?: string;
  version?: string;
  isSemVerMajor?: boolean;
}

export interface AuditPackageVulnerability {
  name?: string;
  severity?: string;
  isDirect?: boolean;
  range?: string;
  nodes?: string[];
  via?: Array<string | AuditViaAdvisory>;
  fixAvailable?: boolean | AuditFixTarget;
}

export interface NpmAuditJson {
  error?: {
    code?: string;
    summary?: string;
    detail?: string;
  };
  metadata?: {
    vulnerabilities?: Record<string, number>;
  };
  vulnerabilities?: Record<string, AuditPackageVulnerability>;
}

export interface DistAssetEntry {
  relativePath: string;
  ext: string;
  rawBytes: number;
  gzipBytes: number;
  thresholdExceeded: boolean;
  budgetLabel: string;
}

export interface DistAnalysisResult {
  assets: DistAssetEntry[];
  jsTotalBytes: number;
  cssTotalBytes: number;
  htmlAndOtherBytes: number;
  totalBytes: number;
  totalGzipBytes: number;
  warnings: string[];
}

export interface BuildSummaryInput {
  status: string;
  buildLogRaw?: string;
  auditRaw?: string;
  smokeRaw?: string;
  distDir?: string;
}

export interface BuildSummaryResult {
  markdown: string;
  passed: boolean;
  distAnalysis: DistAnalysisResult | null;
}

const DEFAULT_JS_CHUNK_BUDGET_KB = 1500;
const HEAVY_LAZY_CHUNK_BUDGET_KB = 3000;
const DEFAULT_CSS_BUDGET_KB = 250;

export const getAllTranslationKeys = (obj: unknown, prefix = ''): string[] => {
  if (!obj || typeof obj !== 'object') return [];
  const record = obj as Record<string, unknown>;
  return Object.keys(record).reduce((acc: string[], key: string) => {
    const currentPath = prefix ? `${prefix}.${key}` : key;
    const value = record[key];
    if (typeof value === 'object' && value !== null) {
      acc.push(...getAllTranslationKeys(value, currentPath));
    } else {
      acc.push(currentPath);
    }
    return acc;
  }, []);
};

export const makeProgressBar = (percent: number): string => {
  const totalWidth = 15;
  const filledWidth = Math.min(totalWidth, Math.max(0, Math.round((percent / 100) * totalWidth)));
  const emptyWidth = totalWidth - filledWidth;
  return `\`${'█'.repeat(filledWidth)}${'░'.repeat(emptyWidth)}\` **${percent.toFixed(1)}%**`;
};

export const escapeMarkdownTableCell = (value: unknown): string =>
  String(value ?? '—')
    .replace(/\|/g, '\\|')
    .replace(/\r?\n/g, ' ')
    .replace(/`/g, '\\`');

const getFilesRecursively = (dir: string, fileList: string[] = []): string[] => {
  if (!fs.existsSync(dir)) return fileList;
  const files = fs.readdirSync(dir);
  for (const file of files) {
    const fullPath = path.join(dir, file);
    if (fs.statSync(fullPath).isDirectory()) {
      getFilesRecursively(fullPath, fileList);
    } else {
      fileList.push(fullPath);
    }
  }
  return fileList;
};

const getChunkBudgetKB = (relativePath: string, ext: string): number | null => {
  if (ext === '.css') return DEFAULT_CSS_BUDGET_KB;
  if (ext !== '.js') return null;
  if (relativePath.includes('vendor-transformers') || relativePath.includes('vendor-debug')) {
    return HEAVY_LAZY_CHUNK_BUDGET_KB;
  }
  return DEFAULT_JS_CHUNK_BUDGET_KB;
};

export const analyzeDistDirectory = (distDir: string): DistAnalysisResult | null => {
  if (!fs.existsSync(distDir)) return null;

  const allFiles = getFilesRecursively(distDir).sort();
  const assets: DistAssetEntry[] = [];
  const warnings: string[] = [];
  let jsTotalBytes = 0;
  let cssTotalBytes = 0;
  let htmlAndOtherBytes = 0;
  let totalGzipBytes = 0;

  for (const file of allFiles) {
    const lowerName = file.toLowerCase();
    // Skip sourcemap and precompressed sidecar artifacts so bundle totals are not inflated
    if (lowerName.endsWith('.map') || lowerName.endsWith('.gz') || lowerName.endsWith('.br')) {
      continue;
    }

    const buffer = fs.readFileSync(file);
    const rawBytes = buffer.length;
    const gzSidecarPath = `${file}.gz`;
    const gzipBytes = fs.existsSync(gzSidecarPath)
      ? fs.statSync(gzSidecarPath).size
      : zlib.gzipSync(buffer).length;

    const ext = path.extname(file).toLowerCase();
    const relativePath = path.relative(distDir, file);

    if (ext === '.js' || ext === '.cjs' || ext === '.mjs') {
      jsTotalBytes += rawBytes;
    } else if (ext === '.css') {
      cssTotalBytes += rawBytes;
    } else {
      htmlAndOtherBytes += rawBytes;
    }
    totalGzipBytes += gzipBytes;

    const budgetKB = getChunkBudgetKB(relativePath, ext);
    const rawKB = rawBytes / 1024;
    const thresholdExceeded = budgetKB !== null && rawKB > budgetKB;
    const budgetLabel = budgetKB !== null ? `<= ${budgetKB} KB` : '—';

    if (thresholdExceeded && budgetKB !== null) {
      warnings.push(
        `- ⚠️ **Budget Warning:** \`${relativePath}\` is **${rawKB.toFixed(1)} KB** raw (**${(gzipBytes / 1024).toFixed(1)} KB** gzip), exceeding the **${budgetKB} KB** budget.`
      );
    }

    assets.push({
      relativePath,
      ext,
      rawBytes,
      gzipBytes,
      thresholdExceeded,
      budgetLabel,
    });
  }

  return {
    assets,
    jsTotalBytes,
    cssTotalBytes,
    htmlAndOtherBytes,
    totalBytes: jsTotalBytes + cssTotalBytes + htmlAndOtherBytes,
    totalGzipBytes,
    warnings,
  };
};

export const buildLintSummary = (input: LintSummaryInput): LintSummaryResult => {
  const cwd = input.cwd || process.cwd();
  const annotations: AnnotationEntry[] = [];
  let markdown = `### ✨ CI Phase: Linting & Static Code Analysis\n\n`;

  let oxlintErrors = 0;
  let oxlintWarnings = 0;
  let oxlintCheckedFiles = 0;
  let oxlintParseFailed = false;
  const oxlintDetails: string[] = [];

  if (input.oxlintRaw && input.oxlintRaw.trim()) {
    try {
      const parsed = JSON.parse(input.oxlintRaw) as OxlintReportJson;
      oxlintCheckedFiles = parsed.number_of_files || 0;
      const diagnostics = Array.isArray(parsed.diagnostics) ? parsed.diagnostics : [];

      for (const item of diagnostics) {
        const severity = (item.severity || 'warning').toLowerCase();
        const isError = severity === 'error';
        if (isError) {
          oxlintErrors++;
        } else {
          oxlintWarnings++;
        }

        const rawFile = item.filename || 'unknown';
        const relativeFile = path.isAbsolute(rawFile) ? path.relative(cwd, rawFile) : rawFile;
        const firstSpan = item.labels?.[0]?.span;
        const line = firstSpan?.line || 1;
        const col = firstSpan?.column || 1;
        const ruleId = item.code || 'oxlint';
        const message = item.message || 'Oxlint diagnostic';

        annotations.push({
          level: isError ? 'error' : 'warning',
          file: relativeFile,
          line,
          col,
          title: `Oxlint [${ruleId}]`,
          message,
        });

        oxlintDetails.push(
          `| ${isError ? '❌ Error' : '⚠️ Warning'} | \`${relativeFile}:${line}:${col}\` | \`${ruleId}\` | ${escapeMarkdownTableCell(message)} |`
        );
      }
    } catch {
      oxlintParseFailed = true;
      markdown += `> ⚠️ **Notice:** Failed to parse Oxlint JSON output.\n\n`;
    }
  }

  let eslintErrors = 0;
  let eslintWarnings = 0;
  let eslintFilesWithIssues = 0;
  let eslintParseFailed = false;
  const eslintRuleBreakdown: Record<string, number> = {};
  const eslintDetails: string[] = [];

  if (input.eslintRaw && input.eslintRaw.trim()) {
    try {
      const report = JSON.parse(input.eslintRaw) as unknown;
      if (Array.isArray(report)) {
        for (const fileObj of report as EslintFileResult[]) {
          const relativePath = path.relative(cwd, fileObj.filePath);
          const messages = fileObj.messages || [];

          if (messages.length > 0) {
            eslintFilesWithIssues++;
            for (const msg of messages) {
              const ruleId = msg.ruleId || 'generic';
              const isError = msg.severity === 2;
              if (isError) {
                eslintErrors++;
              } else {
                eslintWarnings++;
              }
              eslintRuleBreakdown[ruleId] = (eslintRuleBreakdown[ruleId] || 0) + 1;

              annotations.push({
                level: isError ? 'error' : 'warning',
                file: relativePath,
                line: msg.line || 1,
                col: msg.column || 1,
                title: `ESLint [${ruleId}]`,
                message: msg.message,
              });

              eslintDetails.push(
                `| ${isError ? '❌ Error' : '⚠️ Warning'} | \`${relativePath}:${msg.line}:${msg.column}\` | \`${ruleId}\` | ${escapeMarkdownTableCell(msg.message)} |`
              );
            }
          }
        }
      }
    } catch {
      eslintParseFailed = true;
      markdown += `> ⚠️ **Notice:** Failed to parse ESLint report from \`eslint-report.json\`.\n\n`;
    }
  }

  let tscErrors = 0;
  const tscDetails: string[] = [];
  if (input.tscRaw) {
    const lines = input.tscRaw.split('\n');
    const tscRegex = /^([^(]+)\((\d+),(\d+)\): error (TS\d+): (.*)$/;

    for (const line of lines) {
      const match = line.match(tscRegex);
      if (match) {
        tscErrors++;
        const [, file, lineNum, colNum, errorCode, message] = match;
        const relativeFile = path.isAbsolute(file.trim())
          ? path.relative(cwd, file.trim())
          : file.trim();

        annotations.push({
          level: 'error',
          file: relativeFile,
          line: Number(lineNum),
          col: Number(colNum),
          title: `TypeScript [${errorCode}]`,
          message: message.trim(),
        });

        tscDetails.push(
          `| ❌ Error | \`${relativeFile}:${lineNum}:${colNum}\` | \`${errorCode}\` | ${escapeMarkdownTableCell(message.trim())} |`
        );
      } else if (line.trim().startsWith('error TS')) {
        tscErrors++;
        tscDetails.push(`| ❌ Error | \`Global/Unknown\` | \`tsc\` | ${escapeMarkdownTableCell(line.trim())} |`);
      }
    }
  }

  // Enforce zero-warnings gate across both Oxlint and ESLint, plus zero tsc errors
  const totalBlockers = oxlintErrors + oxlintWarnings + eslintErrors + eslintWarnings + tscErrors;
  const passed = totalBlockers === 0 && !oxlintParseFailed && !eslintParseFailed;

  if (passed) {
    markdown += `> 🟢 **All static checks passed with zero errors and zero warnings!**\n\n`;
  } else {
    markdown += `> 🔴 **Static analysis failed with ${totalBlockers} issue(s)!** Please resolve every error/warning shown below.\n\n`;
  }

  markdown += `#### 📊 Static Analysis Summary:\n\n`;
  markdown += `| Quality Check Gate | Status | Errors | Warnings | Scope |\n`;
  markdown += `|---|---|---|---|---|\n`;
  markdown += `| ⚡ **Oxlint (Strict)** | ${oxlintErrors + oxlintWarnings === 0 && !oxlintParseFailed ? '✅ Passed' : '❌ Failed'} | \`${oxlintErrors}\` | \`${oxlintWarnings}\` | ${oxlintCheckedFiles > 0 ? `\`${oxlintCheckedFiles}\` files scanned` : 'Fast AST lint'} |\n`;
  markdown += `| 🚀 **ESLint (Max Warnings = 0)** | ${eslintErrors + eslintWarnings === 0 && !eslintParseFailed ? '✅ Passed' : '❌ Failed'} | \`${eslintErrors}\` | \`${eslintWarnings}\` | \`${eslintFilesWithIssues}\` files with issues |\n`;
  markdown += `| 🛡️ **TypeScript Compiler** | ${tscErrors === 0 ? '✅ Passed' : '❌ Failed'} | \`${tscErrors}\` | \`0\` | Full project (\`tsc --noEmit\`) |\n\n`;

  if (Object.keys(eslintRuleBreakdown).length > 0) {
    markdown += `#### 🏷️ Violated ESLint Rules Breakdown:\n\n`;
    markdown += `| Rule ID | Violations Count |\n`;
    markdown += `|---|---|\n`;
    Object.entries(eslintRuleBreakdown)
      .sort((a, b) => b[1] - a[1])
      .forEach(([rule, count]) => {
        markdown += `| \`${rule}\` | \`${count}\` |\n`;
      });
    markdown += `\n`;
  }

  if (oxlintDetails.length > 0) {
    markdown += `<details open>\n`;
    markdown += `<summary>⚡ Click to inspect Oxlint diagnostics (${oxlintDetails.length})</summary>\n\n`;
    markdown += `| Severity | Location | Code | Message |\n`;
    markdown += `|---|---|---|---|\n`;
    markdown += oxlintDetails.slice(0, 50).join('\n') + '\n';
    if (oxlintDetails.length > 50) {
      markdown += `| ... | ... | ... | *and ${oxlintDetails.length - 50} more Oxlint diagnostics* |\n`;
    }
    markdown += `\n</details>\n\n`;
  }

  if (eslintDetails.length > 0) {
    markdown += `<details open>\n`;
    markdown += `<summary>🔍 Click to inspect ESLint violations (${eslintDetails.length})</summary>\n\n`;
    markdown += `| Severity | Location | Rule ID | Message |\n`;
    markdown += `|---|---|---|---|\n`;
    markdown += eslintDetails.slice(0, 50).join('\n') + '\n';
    if (eslintDetails.length > 50) {
      markdown += `| ... | ... | ... | *and ${eslintDetails.length - 50} more ESLint violations* |\n`;
    }
    markdown += `\n</details>\n\n`;
  }

  if (tscDetails.length > 0) {
    markdown += `<details open>\n`;
    markdown += `<summary>❌ Click to inspect TypeScript compilation errors (${tscErrors})</summary>\n\n`;
    markdown += `| Severity | Location | Error Code | Message |\n`;
    markdown += `|---|---|---|---|\n`;
    markdown += tscDetails.slice(0, 50).join('\n') + '\n';
    if (tscDetails.length > 50) {
      markdown += `| ... | ... | ... | *and ${tscDetails.length - 50} more compilation errors* |\n`;
    }
    markdown += `\n</details>\n\n`;
  }

  markdown += `#### 💡 Next Steps:\n`;
  markdown += `- Run \`npm run lint:full\` locally to verify Oxlint, ESLint, and TypeScript with the exact CI gates.\n\n`;

  return {
    markdown,
    annotations,
    oxlintErrors,
    oxlintWarnings,
    eslintErrors,
    eslintWarnings,
    tscErrors,
    passed,
  };
};

export const buildTestSummary = (input: TestSummaryInput): TestSummaryResult => {
  let markdown = `### 🧪 CI Phase: Test Suite & i18n Localization Audit\n\n`;
  const isStatusSuccess = input.status.toLowerCase() === 'success' || input.status.toLowerCase() === 'true';

  const testStats = { total: 0, passed: 0, failed: 0 };
  const testSuites = { total: 0, passed: 0, failed: 0 };
  const failedTestsList: string[] = [];
  let testsPassed = isStatusSuccess;

  if (input.testResultsRaw && input.testResultsRaw.trim()) {
    try {
      const results = JSON.parse(input.testResultsRaw) as VitestReportJson;
      testStats.total = results.numTotalTests || 0;
      testStats.passed = results.numPassedTests || 0;
      testStats.failed = results.numFailedTests || 0;
      testSuites.total = results.numTotalTestSuites || 0;
      testSuites.passed = results.numPassedTestSuites || 0;
      testSuites.failed = results.numFailedTestSuites || 0;

      if (results.testResults) {
        for (const suite of results.testResults) {
          if (suite.status === 'failed' && suite.assertionResults) {
            for (const testCase of suite.assertionResults) {
              if (testCase.status === 'failed') {
                const suiteName = suite.name.split('/').pop() || suite.name;
                failedTestsList.push(
                  `- **${suiteName}**: ${testCase.ancestorTitles.join(' > ')} &rarr; \`${testCase.title}\``
                );
              }
            }
          }
        }
      }
    } catch {
      markdown += `> ⚠️ **Notice:** Failed to parse unit test metrics from \`test-results.json\`.\n\n`;
    }
  }

  if (testStats.total > 0) {
    if (testStats.failed === 0 && isStatusSuccess) {
      markdown += `> 🟢 **All unit tests passed beautifully!** (Total assertions: **${testStats.passed}/${testStats.total}** across **${testSuites.passed}** suites)\n\n`;
    } else {
      testsPassed = false;
      markdown += `> 🔴 **Test suite failures detected!** **${testStats.failed}** out of **${testStats.total}** tests failed.\n\n`;
    }

    markdown += `#### 📊 Test Execution Summary:\n\n`;
    markdown += `| Metric | Passed | Failed | Total | Pass Rate |\n`;
    markdown += `|---|---|---|---|---|\n`;
    markdown += `| **Test Suites** | \`${testSuites.passed}\` | \`${testSuites.failed}\` | \`${testSuites.total}\` | \`${testSuites.total ? Math.round((testSuites.passed / testSuites.total) * 100) : 0}%\` |\n`;
    markdown += `| **Assertions** | \`${testStats.passed}\` | \`${testStats.failed}\` | \`${testStats.total}\` | \`${testStats.total ? Math.round((testStats.passed / testStats.total) * 100) : 0}%\` |\n\n`;

    if (failedTestsList.length > 0) {
      markdown += `#### ❌ Failed Test Cases:\n\n`;
      markdown += failedTestsList.slice(0, 15).join('\n') + '\n';
      if (failedTestsList.length > 15) {
        markdown += `*and ${failedTestsList.length - 15} more failed tests. Check CI logs for full traces.*\n`;
      }
      markdown += `\n`;
    }
  } else {
    markdown += `> 🟡 **Test suite execution complete.** Status: \`${input.status}\`. Run \`npm run test\` locally to review details.\n\n`;
  }

  markdown += `#### 🌐 i18n Localization Completeness Audit:\n\n`;
  markdown += `Compares all production locales against the master English (\`en\`) key tree.\n\n`;
  markdown += `| Language | Code | Completeness Progress | Translated | Missing | Extra | Status |\n`;
  markdown += `|---|---|---|---|---|---|---|\n`;

  const englishKeys = getAllTranslationKeys(input.translations['en']).sort();
  const englishKeySet = new Set(englishKeys);
  const totalEnglishKeys = englishKeys.length;
  const locales: LocaleAuditEntry[] = [];
  let i18nHasMissing = false;

  markdown += `| **English** | \`en\` | ${makeProgressBar(100)} | \`${totalEnglishKeys}/${totalEnglishKeys}\` | \`0\` | \`0\` | 🟢 Complete (Ref) |\n`;

  const missingDetails: string[] = [];

  for (const lang of Object.keys(input.translations)) {
    if (lang === 'en') continue;

    const targetKeys = getAllTranslationKeys(input.translations[lang]);
    const targetKeySet = new Set(targetKeys);
    const missingKeys = englishKeys.filter((key) => !targetKeySet.has(key));
    const extraKeys = targetKeys.filter((key) => !englishKeySet.has(key));
    const translatedCount = totalEnglishKeys - missingKeys.length;
    const progressPercent = totalEnglishKeys > 0 ? (translatedCount / totalEnglishKeys) * 100 : 0;
    const langName = input.languageNames[lang] || lang;

    if (missingKeys.length > 0) {
      i18nHasMissing = true;
    }

    locales.push({
      code: lang,
      name: langName,
      totalRefKeys: totalEnglishKeys,
      translatedCount,
      missingKeys,
      extraKeys,
    });

    let statusBadge = '🟢 Complete';
    if (progressPercent < 100 && progressPercent >= 90) statusBadge = '🟡 Active Update';
    else if (progressPercent < 90) statusBadge = '🔴 Needs Attention';

    markdown += `| **${langName}** | \`${lang}\` | ${makeProgressBar(progressPercent)} | \`${translatedCount}/${totalEnglishKeys}\` | \`${missingKeys.length}\` | \`${extraKeys.length}\` | ${statusBadge} |\n`;

    if (missingKeys.length > 0) {
      missingDetails.push(`##### 🌐 Locale: **${langName}** (\`${lang}\`) - ${missingKeys.length} missing keys:`);
      missingDetails.push('```json');
      missingDetails.push(JSON.stringify(missingKeys.slice(0, 15), null, 2));
      if (missingKeys.length > 15) {
        missingDetails.push(`// ... and ${missingKeys.length - 15} more keys`);
      }
      missingDetails.push('```\n');
    }
  }

  markdown += `\n`;

  if (input.strictI18n && i18nHasMissing) {
    markdown += `> 🔴 **Strict i18n Gate Failed:** One or more production locales are missing keys compared to \`en\`.\n\n`;
  }

  if (missingDetails.length > 0) {
    markdown += `<details>\n`;
    markdown += `<summary>🔍 Click to inspect missing localization keys</summary>\n\n`;
    markdown += missingDetails.join('\n');
    markdown += `</details>\n\n`;
  }

  const passed = testsPassed && !(input.strictI18n && i18nHasMissing);
  return {
    markdown,
    passed,
    locales,
  };
};

export const buildBuildSummary = (input: BuildSummaryInput): BuildSummaryResult => {
  let markdown = `### 📦 CI Phase: Build Performance, Smoke Check & Security Analysis\n\n`;
  const isStatusSuccess = input.status.toLowerCase() === 'success' || input.status.toLowerCase() === 'true';

  let buildErrorDetails = '';
  let buildFailedFlag = !isStatusSuccess;

  if (input.buildLogRaw) {
    const lines = input.buildLogRaw.split('\n');
    const lowerLog = input.buildLogRaw.toLowerCase();
    if (!isStatusSuccess || lowerLog.includes('build failed') || lowerLog.includes('error:')) {
      const errorLines = lines.filter(
        (line) =>
          line.toLowerCase().includes('error') ||
          line.toLowerCase().includes('failed') ||
          line.toLowerCase().includes('exception') ||
          line.startsWith('❌')
      );
      if (errorLines.length > 0) {
        buildFailedFlag = true;
        buildErrorDetails = `\n\`\`\`text\n${errorLines.slice(0, 30).join('\n')}\n\`\`\`\n`;
      }
    }
  }

  if (!buildFailedFlag) {
    markdown += `> 🟢 **Build compiled successfully!** Production client and server bundles are ready.\n\n`;
  } else {
    markdown += `> 🔴 **Build compilation failed!** Check Vite/esbuild output logs.\n\n`;
    if (buildErrorDetails) {
      markdown += `#### ❌ Compilation Errors detected:\n${buildErrorDetails}\n`;
    }
  }

  // Server Smoke Test Section
  let smokePassed = true;
  if (input.smokeRaw && input.smokeRaw.trim()) {
    markdown += `#### 🚀 Production Server Smoke Check:\n\n`;
    try {
      const smoke = JSON.parse(input.smokeRaw) as SmokeReportJson;
      if (smoke.passed) {
        markdown += `> 🟢 **Server bundle booted cleanly** on ephemeral port \`${smoke.port ?? 'N/A'}\` in **${smoke.latencyMs ?? 0} ms** (\`/api/health\` HTTP ${smoke.healthStatus ?? 200}, \`/\` HTTP ${smoke.rootStatus ?? 200}, security headers verified).\n\n`;
      } else {
        smokePassed = false;
        markdown += `> 🔴 **Server smoke verification failed:** ${escapeMarkdownTableCell(smoke.error || 'Unknown startup error')}\n\n`;
      }
    } catch {
      smokePassed = false;
      markdown += `> ⚠️ **Notice:** Failed to parse \`smoke-report.json\`.\n\n`;
    }
  }

  // Real Zlib Gzip Bundle Analysis
  const distAnalysis = input.distDir ? analyzeDistDirectory(input.distDir) : null;
  markdown += `<details>\n<summary><strong>🔍 Bundle Size & Real Gzip Breakdown:</strong></summary>\n\n`;

  if (distAnalysis) {
    const fileRows = distAnalysis.assets.map((asset) => {
      const rawKB = (asset.rawBytes / 1024).toFixed(1);
      const gzipKB = (asset.gzipBytes / 1024).toFixed(1);
      const badge = asset.thresholdExceeded ? '⚠️ Large' : '🟢';
      const typeLabel = asset.ext.toUpperCase().replace('.', '') || 'ASSET';
      return `| ${badge} | \`${asset.relativePath}\` | \`${rawKB} KB\` | \`${gzipKB} KB\` | \`${asset.budgetLabel}\` | \`${typeLabel}\` |`;
    });

    const totalMB = distAnalysis.totalBytes / (1024 * 1024);
    const totalGzipMB = distAnalysis.totalGzipBytes / (1024 * 1024);
    const safePct = (part: number): number =>
      distAnalysis.totalBytes > 0 ? Math.round((part / distAnalysis.totalBytes) * 100) : 0;

    markdown += `| Guard | Asset Path | Raw Size | Real Gzip Size | Budget | Type |\n`;
    markdown += `|---|---|---|---|---|---|\n`;
    markdown += fileRows.join('\n') + '\n\n';

    markdown += `#### 📊 Bundle Summary:\n\n`;
    markdown += `| Asset Category | Raw Size | Percentage |\n`;
    markdown += `|---|---|---|\n`;
    markdown += `| 💻 **Total JavaScript** | \`${(distAnalysis.jsTotalBytes / (1024 * 1024)).toFixed(2)} MB\` | \`${safePct(distAnalysis.jsTotalBytes)}%\` |\n`;
    markdown += `| 🎨 **Total CSS Assets** | \`${(distAnalysis.cssTotalBytes / (1024 * 1024)).toFixed(2)} MB\` | \`${safePct(distAnalysis.cssTotalBytes)}%\` |\n`;
    markdown += `| 📄 **HTML & Other Assets** | \`${(distAnalysis.htmlAndOtherBytes / (1024 * 1024)).toFixed(2)} MB\` | \`${safePct(distAnalysis.htmlAndOtherBytes)}%\` |\n`;
    markdown += `| 📦 **Grand Total (Excl. Maps/Sidecars)** | **${totalMB.toFixed(2)} MB** (\`${totalGzipMB.toFixed(2)} MB\` gzip) | **100%** |\n\n`;

    if (distAnalysis.warnings.length > 0) {
      markdown += `#### 🚨 Bundle Sizing Warnings:\n\n`;
      markdown += distAnalysis.warnings.join('\n') + '\n\n';
    }
  } else {
    markdown += `> ⚠️ **Notice:** No build folder (\`dist\`) detected to analyze.\n\n`;
  }

  markdown += `</details>\n\n`;

  // Dependency Security Auditing (ENOLOCK-safe)
  let securityPassed = true;
  markdown += `#### 🛡️ Dependency Security Auditing:\n\n`;

  if (input.auditRaw && input.auditRaw.trim()) {
    try {
      const audit = JSON.parse(input.auditRaw) as NpmAuditJson;

      if (audit.error || !audit.metadata?.vulnerabilities) {
        const errorCode = audit.error?.code || 'INVALID_AUDIT';
        const errorSummary = audit.error?.summary || 'Audit metadata missing (lockfile unavailable or registry unreachable).';
        securityPassed = false;
        markdown += `> ⚠️ **Security Audit Incomplete (\`${escapeMarkdownTableCell(errorCode)}\`):** ${escapeMarkdownTableCell(errorSummary)}\n\n`;
      } else {
        const vulnerabilities = audit.metadata.vulnerabilities;
        const totalVulnerabilities = Object.values(vulnerabilities).reduce(
          (sum, val) => sum + (Number(val) || 0),
          0
        );
        const packageVulnerabilities =
          audit.vulnerabilities && typeof audit.vulnerabilities === 'object'
            ? Object.values(audit.vulnerabilities)
            : [];

        if (totalVulnerabilities === 0) {
          markdown += `> 🟢 **Security Scan Passed!** 0 vulnerabilities detected in direct/indirect dependencies.\n\n`;
        } else {
          const highAndCritical = (vulnerabilities.high || 0) + (vulnerabilities.critical || 0);
          if (highAndCritical > 0) {
            securityPassed = false;
            markdown += `> 🔴 **Security Alert!** Detected **${highAndCritical}** High/Critical vulnerability issues.\n\n`;
          } else {
            markdown += `> 🟡 **Security Warnings.** Detected **${totalVulnerabilities}** low/moderate vulnerability issues.\n\n`;
          }
        }

        markdown += `| Severity Level | Detected Counts | Risk Status |\n|---|---:|---|\n`;
        markdown += `| 🚨 **Critical** | \`${vulnerabilities.critical || 0}\` | ${(vulnerabilities.critical || 0) > 0 ? '🔴 Immediate Action Required' : '✅ None detected'} |\n`;
        markdown += `| ⚠️ **High** | \`${vulnerabilities.high || 0}\` | ${(vulnerabilities.high || 0) > 0 ? '🟠 Review & Patch' : '✅ None detected'} |\n`;
        markdown += `| 🟡 **Moderate** | \`${vulnerabilities.moderate || 0}\` | ${(vulnerabilities.moderate || 0) > 0 ? '🟡 Warning' : '✅ None detected'} |\n`;
        markdown += `| 🔵 **Low** | \`${vulnerabilities.low || 0}\` | ${(vulnerabilities.low || 0) > 0 ? '🔵 Low Priority' : '✅ None detected'} |\n`;
        markdown += `| ℹ️ **Info** | \`${vulnerabilities.info || 0}\` | \`Info\` |\n\n`;

        if (packageVulnerabilities.length > 0) {
          markdown += `#### 📋 Affected Dependencies\n\n`;
          markdown += `| Package | Severity | Dependency | Affected Range | Dependency Paths | Advisory / Cause | Fix Available |\n|---|---|---|---|---|---|---|\n`;
          const severityRank: Record<string, number> = {
            critical: 0,
            high: 1,
            moderate: 2,
            low: 3,
            info: 4,
          };
          packageVulnerabilities.sort(
            (a, b) =>
              (severityRank[a.severity || 'info'] ?? 5) - (severityRank[b.severity || 'info'] ?? 5) ||
              (a.name || '').localeCompare(b.name || '')
          );
          for (const item of packageVulnerabilities) {
            const advisoryDetails = (item.via || []).map((entry) => {
              if (typeof entry === 'string') return entry;
              const title = entry.title || 'Security advisory';
              return entry.url ? `[${title}](${entry.url})` : title;
            });
            const fix =
              item.fixAvailable === true
                ? 'Yes (compatible update)'
                : item.fixAvailable === false || item.fixAvailable == null
                  ? 'No automatic fix reported'
                  : `Yes: ${item.fixAvailable.name || item.name || 'package'}@${item.fixAvailable.version || 'updated version'}${item.fixAvailable.isSemVerMajor ? ' (major update)' : ''}`;
            const paths = (item.nodes || []).map((node) => `\`${node}\``).join('<br>') || '—';
            markdown += `| \`${escapeMarkdownTableCell(item.name)}\` | ${escapeMarkdownTableCell(item.severity)} | ${item.isDirect ? 'Direct' : 'Transitive'} | ${escapeMarkdownTableCell(item.range)} | ${paths} | ${advisoryDetails.map(escapeMarkdownTableCell).join('<br>') || '—'} | ${escapeMarkdownTableCell(fix)} |\n`;
          }
          markdown += `\n`;
        }
      }
    } catch (error) {
      securityPassed = false;
      markdown += `> ⚠️ **Notice:** Failed to parse security metrics from \`audit-report.json\`: ${error instanceof Error ? error.message : String(error)}\n\n`;
    }
  } else {
    markdown += `- No security report found. Ensure lockfile-aware \`npm audit --json\` runs before generating the summary.\n\n`;
  }

  return {
    markdown,
    passed: !buildFailedFlag && smokePassed && securityPassed,
    distAnalysis,
  };
};
