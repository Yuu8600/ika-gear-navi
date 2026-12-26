import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  assertNoForbiddenContent,
  fetchSplatoon3InkJson,
  getUserAgent,
} from './lib/splatoon3InkClient.mjs';
import { sanitizeGesotownPayload } from './lib/sanitizeGesotown.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const OUTPUT_PATH = path.resolve(__dirname, '../public/data/gesotown.json');

async function main() {
  console.log(`[fetch:gesotown] User-Agent: ${getUserAgent()}`);

  const [rawGearJson, rawJaLocale] = await Promise.all([
    fetchSplatoon3InkJson('gear.json'),
    fetchSplatoon3InkJson('locale/ja-JP.json'),
  ]);

  const sanitized = sanitizeGesotownPayload(
    rawGearJson,
    rawJaLocale,
    new Date().toISOString(),
  );

  const outputText = `${JSON.stringify(sanitized, null, 2)}\n`;
  // 書き出し直前にも最終ガードを実行
  assertNoForbiddenContent(outputText);

  await mkdir(path.dirname(OUTPUT_PATH), { recursive: true });
  await writeFile(OUTPUT_PATH, outputText, 'utf8');

  const pickupCount = sanitized.items.filter((i) => i.source === 'pickup').length;
  const limitedCount = sanitized.items.filter((i) => i.source === 'limited').length;

  console.log(
    `[fetch:gesotown] Saved ${sanitized.items.length} items (pickup=${pickupCount}, limited=${limitedCount}) -> ${OUTPUT_PATH}`,
  );
  console.log('[fetch:gesotown] Sanitize guard passed (0 forbidden URL/image patterns).');
}

main().catch((error) => {
  console.error('[fetch:gesotown] Failed:', error instanceof Error ? error.message : error);
  process.exit(1);
});
