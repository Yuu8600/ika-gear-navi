import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.css']);
const ALLOWED_FETCH_FILE = 'src/features/gesotown/useGesotownData.ts';

const SRC_FORBIDDEN_PATTERNS = [
  { rule: 'no-nintendo-ref', regex: /nintendo/i, label: 'nintendo を含む記述' },
  { rule: 'no-img-tag', regex: /<img\b/i, label: '<img> タグ' },
  { rule: 'no-png-ref', regex: /\.png\b/i, label: '.png 画像参照' },
  { rule: 'no-webp-ref', regex: /\.webp\b/i, label: '.webp 画像参照' },
];

const GESOTOWN_JSON_FORBIDDEN_PATTERNS = [
  { rule: 'gesotown-no-http', regex: /http/i, label: 'http(s) URL' },
  { rule: 'gesotown-no-nintendo', regex: /nintendo/i, label: 'nintendo 参照' },
  { rule: 'gesotown-no-image', regex: /image/i, label: 'image フィールド/文字列' },
  { rule: 'gesotown-no-png', regex: /\.png\b/i, label: '.png 拡張子' },
  { rule: 'gesotown-no-webp', regex: /\.webp\b/i, label: '.webp 拡張子' },
];

export const REQUIRED_DIST_FILES = [
  'dist/index.html',
  'dist/manifest.webmanifest',
  'dist/sw.js',
  'dist/data/gesotown.json',
  'dist/icons/icon.svg',
  'dist/icons/icon-192.png',
  'dist/icons/icon-512.png',
  'dist/icons/icon-maskable-512.png',
];

function toPosixRelative(rootDir, absPath) {
  return path.relative(rootDir, absPath).split(path.sep).join('/');
}

function isTestPath(posixRelPath) {
  return (
    posixRelPath.includes('/__tests__/') ||
    posixRelPath.startsWith('__tests__/') ||
    /\.test\.[cm]?[jt]sx?$/.test(posixRelPath) ||
    /\.spec\.[cm]?[jt]sx?$/.test(posixRelPath)
  );
}

function collectProductionSrcFiles(rootDir) {
  const srcDir = path.join(rootDir, 'src');
  if (!existsSync(srcDir)) return [];

  const results = [];
  const walk = (currentDir) => {
    const entries = readdirSync(currentDir, { withFileTypes: true });
    for (const entry of entries) {
      const abs = path.join(currentDir, entry.name);
      const rel = toPosixRelative(rootDir, abs);
      if (entry.isDirectory()) {
        if (entry.name === '__tests__') continue;
        walk(abs);
      } else if (entry.isFile()) {
        if (isTestPath(rel)) continue;
        const ext = path.extname(entry.name);
        if (SOURCE_EXTENSIONS.has(ext)) {
          results.push({ abs, rel });
        }
      }
    }
  };

  walk(srcDir);
  results.sort((a, b) => a.rel.localeCompare(b.rel));
  return results;
}

/**
 * クリーン構成監査を実行する純粋関数（テスト・CLI共用）
 * @param {{ rootDir?: string, checkDist?: boolean }} [options]
 */
export function runCleanAudit(options = {}) {
  const __filename = fileURLToPath(import.meta.url);
  const defaultRoot = path.resolve(path.dirname(__filename), '..');
  const rootDir = options.rootDir ?? defaultRoot;
  const shouldCheckDist =
    options.checkDist === true ||
    (options.checkDist === undefined && existsSync(path.join(rootDir, 'dist')));

  const violations = [];

  // 1 & 2. src/ 配下のプロダクションコード監査
  const srcFiles = collectProductionSrcFiles(rootDir);
  for (const { abs, rel } of srcFiles) {
    const content = readFileSync(abs, 'utf8');
    const lines = content.split(/\r?\n/);

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const lineNo = i + 1;

      // 禁止アセット・外部画像チェック
      for (const pattern of SRC_FORBIDDEN_PATTERNS) {
        if (pattern.regex.test(line)) {
          violations.push({
            file: rel,
            line: lineNo,
            rule: pattern.rule,
            detail: `禁止パターン（${pattern.label}）が含まれています`,
          });
        }
      }

      // fetch( 呼び出し先チェック
      if (/\bfetch\s*\(/.test(line)) {
        if (rel !== ALLOWED_FETCH_FILE) {
          violations.push({
            file: rel,
            line: lineNo,
            rule: 'fetch-only-in-gesotown-hook',
            detail: `許可されていないファイルで fetch() が呼ばれています（許可: ${ALLOWED_FETCH_FILE} のみ）`,
          });
        } else if (/https?:\/\/|splatoon3\.ink/i.test(line)) {
          violations.push({
            file: rel,
            line: lineNo,
            rule: 'fetch-must-be-same-origin',
            detail: 'fetch() は同一オリジンの静的JSONのみ許可されています',
          });
        }
      }
    }
  }

  // 3. public/data/gesotown.json のサニタイズ確認
  const gesotownRel = 'public/data/gesotown.json';
  const gesotownAbs = path.join(rootDir, gesotownRel);
  if (!existsSync(gesotownAbs)) {
    violations.push({
      file: gesotownRel,
      line: null,
      rule: 'gesotown-json-exists',
      detail: 'public/data/gesotown.json が存在しません',
    });
  } else {
    const jsonLines = readFileSync(gesotownAbs, 'utf8').split(/\r?\n/);
    for (let i = 0; i < jsonLines.length; i++) {
      const line = jsonLines[i];
      for (const pattern of GESOTOWN_JSON_FORBIDDEN_PATTERNS) {
        if (pattern.regex.test(line)) {
          violations.push({
            file: gesotownRel,
            line: i + 1,
            rule: pattern.rule,
            detail: `禁止パターン（${pattern.label}）が含まれています`,
          });
        }
      }
    }
  }

  // 4. ビルド成果物 (dist/) の必須ファイル確認
  if (shouldCheckDist) {
    for (const relFile of REQUIRED_DIST_FILES) {
      const absFile = path.join(rootDir, relFile);
      if (!existsSync(absFile) || !statSync(absFile).isFile()) {
        violations.push({
          file: relFile,
          line: null,
          rule: 'dist-required-file',
          detail: `必須ビルド成果物が見つかりません: ${relFile}`,
        });
      }
    }
  }

  return {
    ok: violations.length === 0,
    violations,
    checkedSrcFilesCount: srcFiles.length,
    checkedDist: shouldCheckDist,
  };
}

// CLI 直接実行時のエントリポイント
const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const checkDist = process.argv.includes('--check-dist');
  const result = runCleanAudit({ checkDist: checkDist ? true : undefined });

  if (!result.ok) {
    console.error(
      `[audit:clean] FAILED: ${result.violations.length} violation(s) found.`,
    );
    for (const v of result.violations) {
      const loc = v.line !== null ? `${v.file}:${v.line}` : v.file;
      console.error(`  - [${loc}] (${v.rule}) ${v.detail}`);
    }
    process.exit(1);
  }

  console.log(
    `[audit:clean] PASSED: 0 violations (src files=${result.checkedSrcFilesCount}, gesotown.json=clean, dist=${result.checkedDist ? 'verified' : 'skipped'})`,
  );
}
