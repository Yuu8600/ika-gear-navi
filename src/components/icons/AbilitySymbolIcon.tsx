import type { AbilityId } from '../../types/gear';

interface AbilitySymbolIconProps {
  abilityId: AbilityId;
  className?: string;
}

/**
 * 全26種のギアパワーに対応する完全オリジナルの幾何学・抽象記号SVGアイコン
 */
export function AbilitySymbolIcon({
  abilityId,
  className = 'h-4 w-4',
}: AbilitySymbolIconProps) {
  const common = {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true as const,
    className,
  };

  switch (abilityId) {
    // ===== 通常14種 =====
    case 'ink_saver_main':
      // 水滴＋残量バー（メイン効率）
      return (
        <svg {...common}>
          <path d="M12 3.5C9.5 7 7 9.8 7 13a5 5 0 0 0 10 0c0-3.2-2.5-6-5-9.5z" />
          <path d="M9.5 14h5" />
        </svg>
      );
    case 'ink_saver_sub':
      // 小さな水滴＋リング（サブ効率）
      return (
        <svg {...common}>
          <circle cx="12" cy="13" r="6" />
          <path d="M12 4v3" />
          <circle cx="12" cy="13" r="2" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'ink_recovery_up':
      // 水滴＋上向きプラス（インク回復）
      return (
        <svg {...common}>
          <path d="M10 4.5C7.8 7.5 6 10 6 13a4.5 4.5 0 0 0 9 0c0-3-1.8-5.5-5-8.5z" />
          <path d="M18 7v6M15 10h6" />
        </svg>
      );
    case 'run_speed_up':
      // 二重右向き矢印（ヒト速）
      return (
        <svg {...common}>
          <path d="M6 7l5 5-5 5" />
          <path d="M13 7l5 5-5 5" />
        </svg>
      );
    case 'swim_speed_up':
      // 波形＋前進矢印（イカ速）
      return (
        <svg {...common}>
          <path d="M3 15c2-2 4-2 6 0s4 2 6 0 4-2 6 0" />
          <path d="M8 9h9M14 6l3 3-3 3" />
        </svg>
      );
    case 'special_charge_up':
      // 稲妻シンボル（スペ増）
      return (
        <svg {...common}>
          <path d="M13 3L6 13h5l-1 8 8-11h-5l0-7z" />
        </svg>
      );
    case 'special_saver':
      // 盾＋中央ドット（スペ減）
      return (
        <svg {...common}>
          <path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6l7-3z" />
          <circle cx="12" cy="11.5" r="2" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'special_power_up':
      // 4方向スター（スペ強）
      return (
        <svg {...common}>
          <path d="M12 3l2.4 6.6L21 12l-6.6 2.4L12 21l-2.4-6.6L3 12l6.6-2.4L12 3z" />
        </svg>
      );
    case 'quick_respawn':
      // 回転リフレッシュ矢印（復活短縮）
      return (
        <svg {...common}>
          <path d="M20 12a8 8 0 1 1-2.3-5.6" />
          <path d="M20 4v4h-4" />
          <path d="M12 8v4l2.5 1.5" />
        </svg>
      );
    case 'quick_super_jump':
      // 上昇放物線矢印（スパ短）
      return (
        <svg {...common}>
          <path d="M5 18c1-7 5-11 13-12" />
          <path d="M14 4l5 2-2 5" />
          <path d="M4 19h5" />
        </svg>
      );
    case 'sub_power_up':
      // ターゲット照準（サブ性能）
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="7" />
          <circle cx="12" cy="12" r="2.5" />
          <path d="M12 3v3M12 18v3M3 12h3M18 12h3" />
        </svg>
      );
    case 'ink_resistance_up':
      // 足元バリア＋ソール（安全靴）
      return (
        <svg {...common}>
          <path d="M5 14h14l-1.5 3h-11L5 14z" />
          <path d="M4 20h16" />
          <path d="M8 10l4-4 4 4" />
        </svg>
      );
    case 'sub_resistance_up':
      // 防御盾＋斜めガード（サブ軽減）
      return (
        <svg {...common}>
          <path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6l7-3z" />
          <path d="M9 12l2 2 4-4" />
        </svg>
      );
    case 'intensify_action':
      // 上向きツインスパーク（アク強）
      return (
        <svg {...common}>
          <path d="M7 16l5-6 5 6" />
          <path d="M7 11l5-6 5 6" />
          <path d="M12 15v5" />
        </svg>
      );

    // ===== 部位専用12種 =====
    case 'opening_gambit':
      // スタート三角＋スピード線（スタダ）
      return (
        <svg {...common}>
          <path d="M8 6l10 6-10 6V6z" />
          <path d="M4 8v8" />
        </svg>
      );
    case 'last_ditch_effort':
      // 砂時計シンボル（ラスパ）
      return (
        <svg {...common}>
          <path d="M6 4h12M6 20h12" />
          <path d="M8 4v3l4 5 4-5V4" />
          <path d="M8 20v-3l4-5 4 5v3" />
        </svg>
      );
    case 'tenacity':
      // 右肩上がりステップ（逆境）
      return (
        <svg {...common}>
          <path d="M4 18h4v-4h4v-4h4V6h4" />
          <path d="M17 6h3v3" />
        </svg>
      );
    case 'comeback':
      // Uターン復帰矢印（カムバ）
      return (
        <svg {...common}>
          <path d="M7 17V9a5 5 0 0 1 10 0v8" />
          <path d="M14 14l3 3 3-3" />
          <path d="M4 17h6" />
        </svg>
      );
    case 'ninja_squid':
      // 破線ステルス菱形（イカニン）
      return (
        <svg {...common}>
          <path d="M12 4l7 8-7 8-7-8 7-8z" strokeDasharray="3 2.5" />
          <circle cx="12" cy="12" r="2" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'haunt':
      // レーダー波紋（リベンジ）
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="2" fill="currentColor" stroke="none" />
          <path d="M8.5 8.5a5 5 0 0 1 7 0M15.5 15.5a5 5 0 0 1-7 0" />
          <path d="M5.5 5.5a9.2 9.2 0 0 1 13 0M18.5 18.5a9.2 9.2 0 0 1-13 0" />
        </svg>
      );
    case 'thermal_ink':
      // ビューファインダー照準（サーマル）
      return (
        <svg {...common}>
          <path d="M4 9V5h4M16 5h4v4M20 15v4h-4M8 19H4v-4" />
          <circle cx="12" cy="12" r="3" />
        </svg>
      );
    case 'respawn_punisher':
      // 警告ダイヤ＋クロス（ペナアプ）
      return (
        <svg {...common}>
          <path d="M12 3l9 9-9 9-9-9 9-9z" />
          <path d="M9.5 9.5l5 5M14.5 9.5l-5 5" />
        </svg>
      );
    case 'ability_doubler':
      // 重なるツインリング（倍化）
      return (
        <svg {...common}>
          <circle cx="9.5" cy="12" r="5" />
          <circle cx="14.5" cy="12" r="5" />
        </svg>
      );
    case 'stealth_jump':
      // 破線着地アーク（ステジャ）
      return (
        <svg {...common}>
          <path d="M5 17a7 7 0 0 1 14 0" strokeDasharray="3 2.5" />
          <path d="M12 5v8M9.5 10.5L12 13l2.5-2.5" />
          <circle cx="12" cy="17.5" r="1.5" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'object_shredder':
      // ひび割れキューブ（対物）
      return (
        <svg {...common}>
          <rect x="5" y="5" width="14" height="14" rx="2" />
          <path d="M9 5l3 5-2 3 3 6" />
        </svg>
      );
    case 'drop_roller':
      // 回転ドッジ矢印（受け身）
      return (
        <svg {...common}>
          <path d="M18 12a6 6 0 1 1-6-6c2.2 0 4.1 1.2 5.2 3" />
          <path d="M18 5v4h-4" />
          <path d="M4 20h16" />
        </svg>
      );
  }
}
