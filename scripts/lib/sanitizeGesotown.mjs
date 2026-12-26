import { assertNoForbiddenContent } from './splatoon3InkClient.mjs';

/**
 * 部位 __typename → GearSlot マッピング
 */
export const SLOT_TYPE_MAP = Object.freeze({
  HeadGear: 'head',
  ClothingGear: 'clothing',
  ShoesGear: 'shoes',
});

/**
 * 全21ブランドのマッピング（Brand-N 内部ID / 英語名 / 日本語名 → src/data/brands.ts の ID）
 */
export const BRAND_INTERNAL_ID_MAP = Object.freeze({
  'Brand-0': 'squidforce',
  'Brand-1': 'zink',
  'Brand-2': 'krak_on',
  'Brand-3': 'rockenberg',
  'Brand-4': 'zekko',
  'Brand-5': 'forge',
  'Brand-6': 'firefin',
  'Brand-7': 'skalop',
  'Brand-8': 'splash_mob',
  'Brand-9': 'inkline',
  'Brand-10': 'tentatek',
  'Brand-11': 'takoroka',
  'Brand-15': 'annaki',
  'Brand-16': 'enperry',
  'Brand-17': 'toni_kensa',
  'Brand-18': 'z_f',
  'Brand-19': 'barazushi',
  'Brand-20': 'emberz',
  'Brand-97': 'grizzco',
  'Brand-98': 'cuttlegear',
  'Brand-99': 'amiibo',
});

export const BRAND_NAME_MAP = Object.freeze({
  // 英語名
  squidforce: 'squidforce',
  zink: 'zink',
  'krak-on': 'krak_on',
  rockenberg: 'rockenberg',
  zekko: 'zekko',
  forge: 'forge',
  firefin: 'firefin',
  skalop: 'skalop',
  'splash mob': 'splash_mob',
  inkline: 'inkline',
  tentatek: 'tentatek',
  takoroka: 'takoroka',
  annaki: 'annaki',
  enperry: 'enperry',
  'toni kensa': 'toni_kensa',
  'z+f': 'z_f',
  barazushi: 'barazushi',
  emberz: 'emberz',
  cuttlegear: 'cuttlegear',
  grizzco: 'grizzco',
  amiibo: 'amiibo',
  // 日本語名
  バトロイカ: 'squidforce',
  アイロニック: 'zink',
  クラーゲス: 'krak_on',
  ロッケンベルグ: 'rockenberg',
  エゾッコ: 'zekko',
  フォーリマ: 'forge',
  ホッコリー: 'firefin',
  ホタックス: 'skalop',
  ジモン: 'splash_mob',
  シグレニ: 'inkline',
  アロメ: 'tentatek',
  ヤコ: 'takoroka',
  アナアキ: 'annaki',
  エンペリー: 'enperry',
  タタキケンサキ: 'toni_kensa',
  エゾッコリー: 'z_f',
  バラズシ: 'barazushi',
  シチリン: 'emberz',
  アタリメイド: 'cuttlegear',
  クマサン商会: 'grizzco',
});

/**
 * 全26ギアパワーのマッピング（__splatoon3ink_id / 英語名 / 日本語名 → src/data/abilities.ts の ID）
 */
export const ABILITY_S3INK_ID_MAP = Object.freeze({
  '351dbd2ad833da59': 'ink_saver_main',
  '2497992da827dbbf': 'ink_saver_sub',
  '4352d3f254655a4f': 'ink_recovery_up',
  '9da8a55c915271b6': 'run_speed_up',
  '1e735ea69cb58677': 'swim_speed_up',
  bf7742050e8638f9: 'special_charge_up',
  f09d91b4cb53fbe1: 'special_saver',
  '75bb4b4b145f5f22': 'special_power_up',
  '7f6d89f40eabc41d': 'quick_respawn',
  ef78dc3c91f93dbd: 'quick_super_jump',
  a3d44c0645fcc37a: 'sub_power_up',
  '7a177ddb3aeaed0b': 'ink_resistance_up',
  e6cf18b7c3d7777a: 'sub_resistance_up',
  '1f746cec210906af': 'intensify_action',
  '2aa79bd15fcdafe7': 'opening_gambit',
  '79a401dc1b5a80b1': 'last_ditch_effort',
  '7f398a113a8542f9': 'tenacity',
  '719305cabfd863f9': 'comeback',
  '5739c59fcddc57ca': 'ninja_squid',
  c3692f89900a0839: 'haunt',
  ad9a06bbb1123add: 'thermal_ink',
  a94450681ff5481a: 'respawn_punisher',
  fc0d34e5084cfa0c: 'stealth_jump',
  '24f62ff0fc66449b': 'object_shredder',
  '31d03e5fdf33d308': 'drop_roller',
});

export const ABILITY_NAME_MAP = Object.freeze({
  // 英語名（小文字正規化）
  'ink saver (main)': 'ink_saver_main',
  'ink saver (sub)': 'ink_saver_sub',
  'ink recovery up': 'ink_recovery_up',
  'run speed up': 'run_speed_up',
  'swim speed up': 'swim_speed_up',
  'special charge up': 'special_charge_up',
  'special saver': 'special_saver',
  'special power up': 'special_power_up',
  'quick respawn': 'quick_respawn',
  'quick super jump': 'quick_super_jump',
  'sub power up': 'sub_power_up',
  'ink resistance up': 'ink_resistance_up',
  'sub resistance up': 'sub_resistance_up',
  'intensify action': 'intensify_action',
  'opening gambit': 'opening_gambit',
  'last-ditch effort': 'last_ditch_effort',
  tenacity: 'tenacity',
  comeback: 'comeback',
  'ninja squid': 'ninja_squid',
  haunt: 'haunt',
  'thermal ink': 'thermal_ink',
  'respawn punisher': 'respawn_punisher',
  'ability doubler': 'ability_doubler',
  'stealth jump': 'stealth_jump',
  'object shredder': 'object_shredder',
  'drop roller': 'drop_roller',
  // 日本語名（半角括弧正規化後）
  'インク効率アップ(メイン)': 'ink_saver_main',
  'インク効率アップ(サブ)': 'ink_saver_sub',
  インク回復力アップ: 'ink_recovery_up',
  ヒト移動速度アップ: 'run_speed_up',
  イカダッシュ速度アップ: 'swim_speed_up',
  スペシャル増加量アップ: 'special_charge_up',
  スペシャル減少量ダウン: 'special_saver',
  スペシャル性能アップ: 'special_power_up',
  復活時間短縮: 'quick_respawn',
  スーパージャンプ時間短縮: 'quick_super_jump',
  サブ性能アップ: 'sub_power_up',
  相手インク影響軽減: 'ink_resistance_up',
  サブ影響軽減: 'sub_resistance_up',
  アクション強化: 'intensify_action',
  スタートダッシュ: 'opening_gambit',
  ラストスパート: 'last_ditch_effort',
  逆境強化: 'tenacity',
  カムバック: 'comeback',
  イカニンジャ: 'ninja_squid',
  リベンジ: 'haunt',
  サーマルインク: 'thermal_ink',
  復活ペナルティアップ: 'respawn_punisher',
  追加ギアパワー倍化: 'ability_doubler',
  ステルスジャンプ: 'stealth_jump',
  対物攻撃力アップ: 'object_shredder',
  受け身術: 'drop_roller',
});

function normalizeNameKey(raw) {
  return String(raw ?? '')
    .trim()
    .replaceAll('（', '(')
    .replaceAll('）', ')')
    .toLowerCase();
}

function decodeBase64Safe(encoded) {
  if (typeof encoded !== 'string' || encoded.length === 0) return '';
  try {
    return Buffer.from(encoded, 'base64').toString('utf8');
  } catch {
    return '';
  }
}

export function resolveBrandId(brandObj, jaLocale) {
  if (!brandObj || typeof brandObj !== 'object') {
    throw new Error('ブランド情報が欠落しています');
  }

  // 1. base64 Brand-N ID で解決
  if (typeof brandObj.id === 'string') {
    const decoded = decodeBase64Safe(brandObj.id);
    if (decoded && BRAND_INTERNAL_ID_MAP[decoded]) {
      return BRAND_INTERNAL_ID_MAP[decoded];
    }
    const jaName = jaLocale?.brands?.[brandObj.id]?.name;
    if (jaName) {
      const mapped = BRAND_NAME_MAP[normalizeNameKey(jaName)];
      if (mapped) return mapped;
    }
  }

  // 2. 英語名・日本語名で解決
  if (typeof brandObj.name === 'string') {
    const mapped = BRAND_NAME_MAP[normalizeNameKey(brandObj.name)];
    if (mapped) return mapped;
  }

  throw new Error(
    `未知のブランドです: id=${String(brandObj.id)}, name=${String(brandObj.name)}`,
  );
}

export function resolveAbilityId(powerObj, jaLocale) {
  if (!powerObj || typeof powerObj !== 'object') {
    throw new Error('ギアパワー情報が欠落しています');
  }

  // 1. __splatoon3ink_id で解決
  const s3Id = powerObj.__splatoon3ink_id;
  if (typeof s3Id === 'string') {
    if (ABILITY_S3INK_ID_MAP[s3Id]) {
      return ABILITY_S3INK_ID_MAP[s3Id];
    }
    const jaName = jaLocale?.powers?.[s3Id]?.name;
    if (jaName) {
      const mapped = ABILITY_NAME_MAP[normalizeNameKey(jaName)];
      if (mapped) return mapped;
    }
  }

  // 2. 英語名・日本語名で解決
  if (typeof powerObj.name === 'string') {
    const mapped = ABILITY_NAME_MAP[normalizeNameKey(powerObj.name)];
    if (mapped) return mapped;
  }

  throw new Error(
    `未知のギアパワーです: id=${String(s3Id)}, name=${String(powerObj.name)}`,
  );
}

function sanitizeSaleGearEntry(entry, source, jaLocale) {
  if (!entry || typeof entry !== 'object' || !entry.gear) {
    throw new Error(`ゲソタウン商品の構造が不正です (source=${source})`);
  }

  const gear = entry.gear;
  const slot = SLOT_TYPE_MAP[gear.__typename];
  if (!slot) {
    throw new Error(`未知の部位 __typename です: ${String(gear.__typename)}`);
  }

  const gearInkId = gear.__splatoon3ink_id;
  const gearNameJa =
    (typeof gearInkId === 'string' && jaLocale?.gear?.[gearInkId]?.name) ||
    String(gear.name ?? '');

  if (!gearNameJa) {
    throw new Error(`ギア名が取得できません: id=${String(entry.id)}`);
  }

  const brandId = resolveBrandId(gear.brand, jaLocale);
  const mainAbilityId = resolveAbilityId(gear.primaryGearPower, jaLocale);
  const rawSlots = Array.isArray(gear.additionalGearPowers)
    ? gear.additionalGearPowers.length
    : 1;
  const additionalSlots = Math.min(3, Math.max(1, rawSlots));
  const price = Number(entry.price);
  if (!Number.isFinite(price) || price < 0) {
    throw new Error(`価格が不正です: ${String(entry.price)}`);
  }

  const saleEndTime = String(entry.saleEndTime ?? '');
  if (!saleEndTime || Number.isNaN(Date.parse(saleEndTime))) {
    throw new Error(`saleEndTime が不正です: ${saleEndTime}`);
  }

  // ホワイトリスト方式でクリーンな9フィールドのみを返す
  return {
    id: String(entry.id),
    source,
    gearNameJa,
    slot,
    brandId,
    mainAbilityId,
    additionalSlots,
    price,
    saleEndTime,
  };
}

/**
 * splatoon3.ink の gear.json + locale/ja-JP.json を浄化して SanitizedGesotownData へ変換する
 */
export function sanitizeGesotownPayload(
  rawGearJson,
  rawJaLocale,
  fetchedAtIso = new Date().toISOString(),
) {
  const gesotown = rawGearJson?.data?.gesotown;
  if (!gesotown || typeof gesotown !== 'object') {
    throw new Error('gear.json に data.gesotown が含まれていません');
  }

  const pickupBrand = gesotown.pickupBrand ?? null;
  const pickupBrandId = pickupBrand?.brand
    ? resolveBrandId(pickupBrand.brand, rawJaLocale)
    : null;
  const pickupSaleEndTime =
    typeof pickupBrand?.saleEndTime === 'string'
      ? pickupBrand.saleEndTime
      : null;

  const items = [];
  const seenIds = new Set();

  const pickupGears = Array.isArray(pickupBrand?.brandGears)
    ? pickupBrand.brandGears
    : [];
  for (const entry of pickupGears) {
    const item = sanitizeSaleGearEntry(entry, 'pickup', rawJaLocale);
    if (!seenIds.has(item.id)) {
      seenIds.add(item.id);
      items.push(item);
    }
  }

  const limitedGears = Array.isArray(gesotown.limitedGears)
    ? gesotown.limitedGears
    : [];
  for (const entry of limitedGears) {
    const item = sanitizeSaleGearEntry(entry, 'limited', rawJaLocale);
    if (!seenIds.has(item.id)) {
      seenIds.add(item.id);
      items.push(item);
    }
  }

  const result = {
    schemaVersion: 1,
    fetchedAt: fetchedAtIso,
    sourceName: 'Splatoon3.ink',
    pickupBrandId,
    pickupSaleEndTime,
    items,
  };

  // 出力直前の厳格サニタイズチェック
  assertNoForbiddenContent(JSON.stringify(result));

  return result;
}
