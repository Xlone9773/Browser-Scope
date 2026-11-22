import fs from 'fs';
import path from 'path';
import { en } from '../utils/i18n/en.js';
import { zhCN } from '../utils/i18n/zh-CN.js';
import { zhTW } from '../utils/i18n/zh-TW.js';
import { zhHK } from '../utils/i18n/zh-HK.js';
import { ja } from '../utils/i18n/ja.js';
import { ru } from '../utils/i18n/ru.js';
import { languageNames } from '../utils/i18n/index.js';
import {
  buildBuildSummary,
  buildLintSummary,
  buildTestSummary,
} from './lib/ciSummary.js';

const translations: Record<string, unknown> = {
  en,
  'zh-CN': zhCN,
  'zh-TW': zhTW,
  'zh-HK': zhHK,
  ja,
  ru,
};

const readOptionalFile = (filePath: string): string | undefined => {
  if (!fs.existsSync(filePath)) return undefined;
  return fs.readFileSync(filePath, 'utf8');
};

const getArgValue = (args: string[], flag: string): string => {
  const arg = args.find((item) => item.startsWith(`${flag}=`));
  return arg ? arg.slice(flag.length + 1) : '';
};

const main = (): void => {
  const args = process.argv.slice(2);
  const mode = getArgValue(args, '--mode');
  const status = getArgValue(args, '--status') || 'success';
  const strictI18n = args.includes('--strict-i18n');
  const cwd = process.cwd();

  let markdown: string;

  if (mode === 'lint') {
    const result = buildLintSummary({
      oxlintRaw: readOptionalFile(path.join(cwd, 'oxlint-report.json')),
      eslintRaw: readOptionalFile(path.join(cwd, 'eslint-report.json')),
      tscRaw: readOptionalFile(path.join(cwd, 'tsc-output.log')),
      cwd,
    });
    for (const annotation of result.annotations) {
      console.log(
        `::${annotation.level} file=${annotation.file},line=${annotation.line},col=${annotation.col},title=${annotation.title}::${annotation.message}`
      );
    }
    markdown = result.markdown;
    if (!result.passed) {
      process.exitCode = 1;
    }
  } else if (mode === 'test') {
    const result = buildTestSummary({
      testResultsRaw: readOptionalFile(path.join(cwd, 'test-results.json')),
      status,
      translations,
      languageNames,
      strictI18n,
    });
    markdown = result.markdown;
    if (!result.passed) {
      process.exitCode = 1;
    }
  } else if (mode === 'build') {
    const result = buildBuildSummary({
      status,
      buildLogRaw: readOptionalFile(path.join(cwd, 'build-output.log')),
      auditRaw: readOptionalFile(path.join(cwd, 'audit-report.json')),
      smokeRaw: readOptionalFile(path.join(cwd, 'smoke-report.json')),
      distDir: path.join(cwd, 'dist'),
    });
    markdown = result.markdown;
    if (!result.passed) {
      process.exitCode = 1;
    }
  } else {
    console.error(`Unknown or missing --mode flag: "${mode}"`);
    process.exitCode = 1;
    return;
  }

  const summaryFile = process.env.GITHUB_STEP_SUMMARY;
  if (summaryFile) {
    fs.appendFileSync(summaryFile, markdown);
    console.log(`✨ Successfully appended --mode=${mode} summary to $GITHUB_STEP_SUMMARY.`);
  } else {
    console.log(`\n=== LOCAL CI SUMMARY: MODE [${mode.toUpperCase()}] ===`);
    console.log(markdown);
    console.log('====================================================\n');
  }
};

main();
