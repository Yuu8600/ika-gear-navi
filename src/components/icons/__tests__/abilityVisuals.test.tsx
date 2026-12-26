// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ABILITIES } from '../../../data';
import { AbilityBadge } from '../../AbilityBadge';
import { ABILITY_VISUALS } from '../abilityVisuals';

const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

describe('全26ギアパワー 配色・ピクトグラム・タイルUI検証', () => {
  afterEach(() => {
    cleanup();
  });

  it('全26ギアパワーすべてに有効な6桁HEXカラー定義とモチーフ説明が揃っていること', () => {
    const visualKeys = Object.keys(ABILITY_VISUALS);
    expect(visualKeys).toHaveLength(26);

    for (const ability of ABILITIES) {
      const theme = ABILITY_VISUALS[ability.id];
      expect(theme, `テーマ未定義: ${ability.id}`).toBeDefined();
      expect(theme.primaryHex).toMatch(HEX_COLOR_RE);
      expect(theme.secondaryHex).toMatch(HEX_COLOR_RE);
      expect(theme.tileBgHex).toMatch(HEX_COLOR_RE);
      expect(theme.tileBorderHex).toMatch(HEX_COLOR_RE);
      expect(theme.iconPrimaryHex).toMatch(HEX_COLOR_RE);
      expect(theme.iconSecondaryHex).toMatch(HEX_COLOR_RE);
      expect(theme.labelHex).toMatch(HEX_COLOR_RE);
      expect(theme.pictogramNote.trim().length).toBeGreaterThan(0);

      // モノクロ2種（イカニンジャ・ステルスジャンプ）のみダークタイル
      if (ability.id === 'ninja_squid' || ability.id === 'stealth_jump') {
        expect(theme.isDarkTile).toBe(true);
      } else {
        expect(theme.isDarkTile).toBe(false);
      }
    }
  });

  it('全26種すべてが tile / tile-sm / pill でSVGピクトグラムと日本語ラベルを併記描画すること', () => {
    for (const variant of ['tile', 'tile-sm', 'pill'] as const) {
      for (const ability of ABILITIES) {
        const { container, unmount } = render(
          <AbilityBadge abilityId={ability.id} variant={variant} />,
        );

        const svg = container.querySelector('svg');
        expect(svg, `${ability.id} (${variant}) にSVGがありません`).not.toBeNull();
        expect(svg!.getAttribute('viewBox')).toBe('0 0 24 24');
        expect(container.textContent).toContain(ability.shortNameJa);

        // 部位専用12種は tile / tile-sm に「専」マークが付与されること
        if (ability.category === 'exclusive' && variant !== 'pill') {
          expect(container.textContent).toContain('専');
        }

        unmount();
      }
    }
  });
});
