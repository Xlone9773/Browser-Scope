import { execFileSync } from 'child_process';
import fs from 'fs';

const OXLINT_FILE_RE = /\.(js|jsx|mjs|cjs|ts|tsx)$/;
const ESLINT_FILE_RE = /\.(ts|tsx)$/;

const args = process.argv.slice(2);
const isStagedOnly = args.includes('--staged');
const forceFullScan = args.includes('--full');
const isCI = process.env.GITHUB_ACTIONS === 'true';

const npxCmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const files = new Set();

function addFileIfValid(filePath) {
  if (!filePath) return;
  const normalized = filePath.replace(/^"|"$/g, '');
  if (OXLINT_FILE_RE.test(normalized) && fs.existsSync(normalized)) {
    files.add(normalized);
  }
}

function runTool(tool, toolArgs) {
  execFileSync(npxCmd, [tool, ...toolArgs], { stdio: 'inherit' });
}

function runFullScan() {
  console.log('\n🚀 Running full-scan oxlint (--deny-warnings)...');
  try {
    runTool('oxlint', ['--deny-warnings']);
  } catch {
    console.error('❌ oxlint found errors or warnings.');
    process.exit(1);
  }

  console.log('\n🚀 Running full-scan eslint (--max-warnings=0)...');
  try {
    runTool('eslint', ['.', '--max-warnings=0', '--cache', '--cache-strategy', 'content']);
  } catch {
    console.error('❌ eslint found errors or warnings.');
    process.exit(1);
  }

  console.log('\n✅ Full-scan linting completed with zero warnings!');
}

function runChangedLint(fileList) {
  const oxlintTargets = fileList.filter((file) => OXLINT_FILE_RE.test(file));
  const eslintTargets = fileList.filter((file) => ESLINT_FILE_RE.test(file));

  console.log(`\n🔍 Found ${fileList.length} changed file(s) to lint:`);
  fileList.forEach((file) => console.log(`  - ${file}`));

  if (oxlintTargets.length > 0) {
    console.log('\n🚀 Running oxlint (--deny-warnings) on changed files...');
    try {
      runTool('oxlint', ['--deny-warnings', ...oxlintTargets]);
    } catch {
      console.error('❌ oxlint found errors or warnings.');
      process.exit(1);
    }
  }

  if (eslintTargets.length > 0) {
    console.log('\n🚀 Running eslint (--max-warnings=0) on changed TypeScript files...');
    try {
      runTool('eslint', [
        '--max-warnings=0',
        '--cache',
        '--cache-strategy',
        'content',
        ...eslintTargets,
      ]);
    } catch {
      console.error('❌ eslint found errors or warnings.');
      process.exit(1);
    }
  }

  console.log('\n✅ Incremental linting completed with zero warnings!');
}

if (forceFullScan) {
  runFullScan();
  process.exit(0);
}

let inGitRepo = true;
try {
  execFileSync('git', ['rev-parse', '--is-inside-work-tree'], { stdio: 'ignore' });
} catch {
  inGitRepo = false;
}

if (!inGitRepo) {
  console.warn('ℹ️ Not inside a Git repository; safely falling back to full-scan lint.');
  runFullScan();
  process.exit(0);
}

if (isStagedOnly) {
  try {
    const stagedOutput = execFileSync(
      'git',
      ['diff', '--cached', '--name-only', '--diff-filter=ACMR'],
      { encoding: 'utf8' }
    );
    for (const line of stagedOutput.split('\n')) {
      addFileIfValid(line.trim());
    }
  } catch (err) {
    console.warn('⚠️ git diff --cached failed:', err instanceof Error ? err.message : String(err));
  }
} else {
  try {
    const statusOutput = execFileSync('git', ['status', '--porcelain', '-uall'], {
      encoding: 'utf8',
    });
    for (const line of statusOutput.split('\n')) {
      if (!line) continue;
      const status = line.substring(0, 2);
      if (status.includes('D')) continue;

      let filePath = line.substring(3).trim();
      if (status.startsWith('R')) {
        const parts = filePath.split(' -> ');
        filePath = parts[parts.length - 1];
      }
      addFileIfValid(filePath);
    }
  } catch (err) {
    console.warn('⚠️ git status failed:', err instanceof Error ? err.message : String(err));
  }
}

let gitDiffSuccess = false;
if (isCI && !isStagedOnly) {
  console.log('🤖 Detected GitHub Actions CI environment. Detecting committed files...');
  const diffStrategies = [];

  if (process.env.GITHUB_BASE_REF) {
    const baseRef = process.env.GITHUB_BASE_REF;
    diffStrategies.push({
      name: `git diff origin/${baseRef}...HEAD`,
      gitArgs: ['diff', '--name-only', '--diff-filter=ACMR', `origin/${baseRef}...HEAD`],
    });
    diffStrategies.push({
      name: `git diff ${baseRef}...HEAD`,
      gitArgs: ['diff', '--name-only', '--diff-filter=ACMR', `${baseRef}...HEAD`],
    });
  }

  diffStrategies.push({
    name: 'git diff HEAD~1',
    gitArgs: ['diff', '--name-only', '--diff-filter=ACMR', 'HEAD~1'],
  });

  diffStrategies.push({
    name: 'git diff-tree HEAD',
    gitArgs: ['diff-tree', '--no-commit-id', '--name-only', '--diff-filter=ACMR', '-r', 'HEAD'],
  });

  for (const strategy of diffStrategies) {
    try {
      const output = execFileSync('git', strategy.gitArgs, { encoding: 'utf8' });
      for (const line of output.split('\n')) {
        addFileIfValid(line.trim());
      }
      console.log(`✅ Strategy ${strategy.name} succeeded.`);
      gitDiffSuccess = true;
      break;
    } catch {
      console.warn(`❌ Strategy ${strategy.name} failed, trying next fallback...`);
    }
  }
}

const finalFiles = Array.from(files);

if (isCI && !gitDiffSuccess) {
  console.warn('⚠️ All Git diff strategies failed in CI. Falling back to full scan!');
  runFullScan();
} else if (finalFiles.length === 0) {
  console.log('✨ No changed JS/TS files found. Skipping linter.');
} else {
  runChangedLint(finalFiles);
}
