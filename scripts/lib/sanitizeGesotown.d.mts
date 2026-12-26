import type { AbilityId, GearSlot } from '../../src/types/gear';
import type { SanitizedGesotownData } from '../../src/types/gesotown';

export const SLOT_TYPE_MAP: Readonly<Record<string, GearSlot>>;
export const BRAND_INTERNAL_ID_MAP: Readonly<Record<string, string>>;
export const BRAND_NAME_MAP: Readonly<Record<string, string>>;
export const ABILITY_S3INK_ID_MAP: Readonly<Record<string, AbilityId>>;
export const ABILITY_NAME_MAP: Readonly<Record<string, AbilityId>>;

export function resolveBrandId(brandObj: unknown, jaLocale?: unknown): string;
export function resolveAbilityId(powerObj: unknown, jaLocale?: unknown): AbilityId;
export function sanitizeGesotownPayload(
  rawGearJson: unknown,
  rawJaLocale: unknown,
  fetchedAtIso?: string,
): SanitizedGesotownData;
