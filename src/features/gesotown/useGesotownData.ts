import { useCallback, useEffect, useState } from 'react';
import { ABILITY_MAP, BRAND_MAP } from '../../data';
import type { AbilityId, GearSlot } from '../../types/gear';
import type {
  SanitizedGesotownData,
  SanitizedGesotownItem,
} from '../../types/gesotown';

export type GesotownLoadStatus = 'loading' | 'ready' | 'error' | 'all_expired';

const VALID_SLOTS = new Set<GearSlot>(['head', 'clothing', 'shoes']);

function isValidItem(value: unknown): value is SanitizedGesotownItem {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  if (typeof item.id !== 'string' || item.id.length === 0) return false;
  if (item.source !== 'pickup' && item.source !== 'limited') return false;
  if (typeof item.gearNameJa !== 'string' || item.gearNameJa.length === 0) return false;
  if (typeof item.slot !== 'string' || !VALID_SLOTS.has(item.slot as GearSlot)) return false;
  if (typeof item.brandId !== 'string' || !BRAND_MAP[item.brandId]) return false;
  if (
    typeof item.mainAbilityId !== 'string' ||
    !ABILITY_MAP[item.mainAbilityId as AbilityId]
  ) {
    return false;
  }
  if (
    typeof item.additionalSlots !== 'number' ||
    !Number.isInteger(item.additionalSlots) ||
    item.additionalSlots < 1 ||
    item.additionalSlots > 3
  ) {
    return false;
  }
  if (typeof item.price !== 'number' || !Number.isFinite(item.price) || item.price < 0) {
    return false;
  }
  if (typeof item.saleEndTime !== 'string' || Number.isNaN(Date.parse(item.saleEndTime))) {
    return false;
  }
  return true;
}

export function validateGesotownData(value: unknown): SanitizedGesotownData | null {
  if (!value || typeof value !== 'object') return null;
  const data = value as Record<string, unknown>;
  if (data.schemaVersion !== 1) return null;
  if (typeof data.fetchedAt !== 'string' || Number.isNaN(Date.parse(data.fetchedAt))) {
    return null;
  }
  if (data.sourceName !== 'Splatoon3.ink') return null;
  if (!Array.isArray(data.items)) return null;

  const validItems: SanitizedGesotownItem[] = [];
  for (const item of data.items) {
    if (!isValidItem(item)) return null;
    validItems.push(item);
  }

  return {
    schemaVersion: 1,
    fetchedAt: data.fetchedAt,
    sourceName: 'Splatoon3.ink',
    pickupBrandId: typeof data.pickupBrandId === 'string' ? data.pickupBrandId : null,
    pickupSaleEndTime:
      typeof data.pickupSaleEndTime === 'string' ? data.pickupSaleEndTime : null,
    items: validItems,
  };
}

export interface UseGesotownDataResult {
  status: GesotownLoadStatus;
  data: SanitizedGesotownData | null;
  errorMessage: string | null;
  reload: () => void;
}

/**
 * 同一オリジンの静的JSON（${import.meta.env.BASE_URL}data/gesotown.json）を読み込むフック
 * ※外部APIへ直接アクセスしない設計（docs/RULES.md 規約3厳守）
 */
export function useGesotownData(): UseGesotownDataResult {
  const [status, setStatus] = useState<GesotownLoadStatus>('loading');
  const [data, setData] = useState<SanitizedGesotownData | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const reload = useCallback(() => {
    setReloadNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    async function load() {
      setStatus('loading');
      setErrorMessage(null);
      try {
        const base = import.meta.env.BASE_URL ?? '/';
        const normalizedBase = base.endsWith('/') ? base : `${base}/`;
        const res = await fetch(`${normalizedBase}data/gesotown.json`, {
          signal: controller.signal,
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const raw: unknown = await res.json();
        const validated = validateGesotownData(raw);
        if (!validated) {
          throw new Error('ゲソタウンデータの形式が不正です');
        }
        if (cancelled) return;

        const nowMs = Date.now();
        const hasActive = validated.items.some(
          (item) => Date.parse(item.saleEndTime) > nowMs,
        );
        setData(validated);
        setStatus(hasActive ? 'ready' : 'all_expired');
      } catch (err) {
        if (cancelled) return;
        setData(null);
        setStatus('error');
        setErrorMessage(
          err instanceof Error ? err.message : 'データ取得に失敗しました',
        );
      }
    }

    void load();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [reloadNonce]);

  return { status, data, errorMessage, reload };
}
