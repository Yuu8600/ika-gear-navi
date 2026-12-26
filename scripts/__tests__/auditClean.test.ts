import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { REQUIRED_DIST_FILES, runCleanAudit } from '../auditClean.mjs';

const tempDirs: string[] = [];

function createTempRepo(options?: { withDist?: boolean }): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ika-audit-test-'));
  tempDirs.push(dir);

  mkdirSync(path.join(dir, 'src/features/gesotown'), { recursive: true });
  mkdirSync(path.join(dir, 'public/data'), { recursive: true });

  writeFileSync(
    path.join(dir, 'src/features/gesotown/useGesotownData.ts'),
    `export async function load() {\n  return fetch(\`\${import.meta.env.BASE_URL}data/gesotown.json\`);\n}\n`,
    'utf8',
  );
  writeFileSync(
    path.join(dir, 'public/data/gesotown.json'),
    JSON.stringify({ schemaVersion: 1, sourceName: 'Splatoon3.ink', items: [] }),
    'utf8',
  );

  if (options?.withDist) {
    for (const rel of REQUIRED_DIST_FILES) {
      const abs = path.join(dir, rel);
      mkdirSync(path.dirname(abs), { recursive: true });
      writeFileSync(abs, 'ok', 'utf8');
    }
  }

  return dir;
}

describe('クリーン構成自動監査スクリプト (auditClean)', () => {
  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()!;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('正常なクリーン構成（dist 含む）では違反0件でパスすること', () => {
    const dir = createTempRepo({ withDist: true });
    const result = runCleanAudit({ rootDir: dir, checkDist: true });

    expect(result.ok).toBe(true);
    expect(result.violations).toEqual([]);
    expect(result.checkedDist).toBe(true);
  });

  it('src/ プロダクションコード内の禁止アセット（nintendo / <img / .png / .webp）を行番号付きで検知すること', () => {
    const dir = createTempRepo();
    writeFileSync(
      path.join(dir, 'src/BadComponent.tsx'),
      [
        'export function Bad() {',
        '  const x = "cdn.nintendo.net";',
        '  return <img src="foo.png" data-alt="bar.webp" />;',
        '}',
      ].join('\n'),
      'utf8',
    );

    const result = runCleanAudit({ rootDir: dir, checkDist: false });
    expect(result.ok).toBe(false);

    const rules = result.violations.map((v) => `${v.file}:${v.line}:${v.rule}`);
    expect(rules).toContain('src/BadComponent.tsx:2:no-nintendo-ref');
    expect(rules).toContain('src/BadComponent.tsx:3:no-img-tag');
    expect(rules).toContain('src/BadComponent.tsx:3:no-png-ref');
    expect(rules).toContain('src/BadComponent.tsx:3:no-webp-ref');
  });

  it('許可外ファイルでの fetch() および useGesotownData.ts での外部URL fetch() を検知すること', () => {
    const dir = createTempRepo();
    writeFileSync(
      path.join(dir, 'src/Other.ts'),
      'export const x = () => fetch("/api/foo");\n',
      'utf8',
    );
    writeFileSync(
      path.join(dir, 'src/features/gesotown/useGesotownData.ts'),
      'export const y = () => fetch("https://splatoon3.ink/data/gear.json");\n',
      'utf8',
    );

    const result = runCleanAudit({ rootDir: dir, checkDist: false });
    expect(result.ok).toBe(false);
    expect(result.violations.some((v) => v.rule === 'fetch-only-in-gesotown-hook')).toBe(
      true,
    );
    expect(result.violations.some((v) => v.rule === 'fetch-must-be-same-origin')).toBe(
      true,
    );
  });

  it('public/data/gesotown.json の禁止文字列混入および dist/ の必須ファイル欠落を検知すること', () => {
    const dir = createTempRepo({ withDist: true });
    writeFileSync(
      path.join(dir, 'public/data/gesotown.json'),
      JSON.stringify({ image: 'https://assets.example/icon.png' }),
      'utf8',
    );
    rmSync(path.join(dir, 'dist/sw.js'));

    const result = runCleanAudit({ rootDir: dir, checkDist: true });
    expect(result.ok).toBe(false);
    expect(result.violations.some((v) => v.rule === 'gesotown-no-http')).toBe(true);
    expect(result.violations.some((v) => v.rule === 'gesotown-no-image')).toBe(true);
    expect(result.violations.some((v) => v.rule === 'gesotown-no-png')).toBe(true);
    expect(
      result.violations.some(
        (v) => v.rule === 'dist-required-file' && v.file === 'dist/sw.js',
      ),
    ).toBe(true);
  });

  it('実リポジトリの src/ と public/data/gesotown.json がクリーン監査をパスすること', () => {
    const result = runCleanAudit({ checkDist: false });
    expect(result.ok).toBe(true);
    expect(result.violations).toEqual([]);
  });
});
