/**
 * splatoon3.ink 共通取得ユーティリティ（Phase 2 の schedules.json 等にも流用可能）
 * Data Access ポリシーに従い、必ず連絡先・識別子を含むカスタム User-Agent を付与する。
 */

export const SPLATOON3_INK_BASE_URL = 'https://splatoon3.ink/data';

export const DEFAULT_USER_AGENT =
  'ika-gear-navi/0.1 (+https://github.com/OWNER/ika-gear-navi)';

export function getUserAgent() {
  const fromEnv = process.env.SPLATOON3_INK_USER_AGENT?.trim();
  return fromEnv && fromEnv.length > 0 ? fromEnv : DEFAULT_USER_AGENT;
}

/**
 * splatoon3.ink から指定パスのJSONを取得する
 * @param {string} relativePath 例: 'gear.json', 'locale/ja-JP.json'
 */
export async function fetchSplatoon3InkJson(relativePath) {
  const cleanPath = relativePath.replace(/^\/+/, '');
  const url = `${SPLATOON3_INK_BASE_URL}/${cleanPath}`;
  const response = await fetch(url, {
    headers: {
      'User-Agent': getUserAgent(),
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(15000),
  });

  if (!response.ok) {
    throw new Error(
      `splatoon3.ink からの取得に失敗しました (${cleanPath}): HTTP ${response.status} ${response.statusText}`,
    );
  }

  return response.json();
}

const FORBIDDEN_PATTERNS = [
  { name: 'URL scheme (http/https)', regex: /https?:\/\//i },
  { name: 'Nintendo reference', regex: /nintendo/i },
  { name: 'image field/word', regex: /\bimage\b/i },
  { name: 'PNG extension', regex: /\.png\b/i },
  { name: 'WebP extension', regex: /\.webp\b/i },
  { name: 'JPEG extension', regex: /\.jpe?g\b/i },
  { name: 'splatnet asset path', regex: /splatnet/i },
  { name: 'assets.splatoon3.ink host', regex: /assets\.splatoon3\.ink/i },
];

/**
 * 出力直前の厳格サニタイズチェック：
 * 画像URLや公式アセット由来の文字列が混入していれば即座にエラーを投げる。
 * @param {string} serializedJson
 */
export function assertNoForbiddenContent(serializedJson) {
  for (const { name, regex } of FORBIDDEN_PATTERNS) {
    if (regex.test(serializedJson)) {
      throw new Error(
        `サニタイズ検証エラー: 禁止パターン (${name}) が生成JSONに含まれています`,
      );
    }
  }
}
