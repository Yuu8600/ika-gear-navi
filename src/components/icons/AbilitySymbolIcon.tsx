import type { AbilityId } from '../../types/gear';
import { ABILITY_VISUALS } from './abilityVisuals';

interface AbilitySymbolIconProps {
  abilityId: AbilityId;
  className?: string;
}

/**
 * 全26種の「意味直結・汎用ピクトグラムSVG」（完全オリジナル・2色テーマ対応）
 * - viewBox="0 0 24 24" / 統一線幅・角丸トーン
 * - 公式デザインの模倣を排除し、一般的なメタファー（タンク・ボム・走る人・波・盾・時計等）のみ使用
 */
export function AbilitySymbolIcon({
  abilityId,
  className = 'h-5 w-5',
}: AbilitySymbolIconProps) {
  const theme = ABILITY_VISUALS[abilityId];
  const p = theme.iconPrimaryHex;
  const s = theme.iconSecondaryHex;
  const fillP = theme.primaryHex;

  const common = {
    viewBox: '0 0 24 24',
    fill: 'none',
    strokeWidth: 1.9,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true as const,
    className,
  };

  switch (abilityId) {
    // ===== 通常14種 =====
    case 'ink_saver_main':
      // 縦型タンクゲージ（目盛り付き）＋小さな滴
      return (
        <svg {...common}>
          <rect x="4.5" y="4" width="9" height="16" rx="2.5" fill={fillP} fillOpacity="0.35" stroke={p} />
          <path d="M7 8.5h4M7 12h3M7 15.5h4" stroke={p} />
          <path d="M18 8c-1.5 2.2-2.5 3.6-2.5 5a2.5 2.5 0 0 0 5 0c0-1.4-1-2.8-2.5-5z" fill={s} stroke={s} strokeWidth="1.4" />
        </svg>
      );

    case 'ink_saver_sub':
      // 爆弾／ボムシルエット＋残量バー
      return (
        <svg {...common}>
          <circle cx="11" cy="12" r="5.2" fill={fillP} fillOpacity="0.24" stroke={p} />
          <path d="M14.5 7.5l2-2M16.5 5.5l2-.5M16.5 5.5l.5-2" stroke={s} />
          <rect x="5" y="19" width="14" height="2.4" rx="1.2" fill={s} stroke={p} strokeWidth="1.2" />
        </svg>
      );

    case 'ink_recovery_up':
      // タンクゲージ＋上向き回復矢印
      return (
        <svg {...common}>
          <rect x="4" y="5" width="8.5" height="14.5" rx="2" fill={fillP} fillOpacity="0.28" stroke={p} />
          <path d="M6.5 13h3.5M6.5 16h3.5" stroke={p} />
          <path d="M17.5 18V6.5M14.5 9.5L17.5 6.5l3 3" stroke={s} strokeWidth="2.2" />
        </svg>
      );

    case 'run_speed_up':
      // 走る人の汎用ピクトグラム＋後ろのスピード風線
      return (
        <svg {...common}>
          <circle cx="15" cy="5.5" r="2" fill={p} stroke="none" />
          <path d="M14.5 8.5l-2 4.5 3 2.5-1 4.5M12.5 13l-3 2.5-1.5 3.5M10.5 10l4-1.5 3 1.5" stroke={p} />
          <path d="M3 9.5h4.5M2.5 13.5h4M4 17.5h3" stroke={s} />
        </svg>
      );

    case 'swim_speed_up':
      // 流れる波（ウェーブ）＋鋭い右向き二重矢印
      return (
        <svg {...common}>
          <path d="M3 16.5c2-2 4-2 6 0s4 2 6 0 4-2 6 0" stroke={s} strokeWidth="2.2" />
          <path d="M3 20c2-1.8 4-1.8 6 0s4 1.8 6 0 4-1.8 6 0" stroke={p} strokeOpacity="0.55" strokeWidth="1.6" />
          <path d="M6.5 6.5l4.5 4-4.5 4M13 6.5l4.5 4-4.5 4" stroke={p} strokeWidth="2.2" />
        </svg>
      );

    case 'special_charge_up':
      // 円形チャージメーター＋上向き矢印
      return (
        <svg {...common}>
          <path d="M19.5 12a7.5 7.5 0 1 1-2.4-5.5" stroke={p} strokeWidth="2.2" />
          <path d="M12 16V8.5M9 11.5L12 8.5l3 3" stroke={s} strokeWidth="2.2" />
        </svg>
      );

    case 'special_saver':
      // ゲージ＋下向き減少を防ぐ小さな盾
      return (
        <svg {...common}>
          <rect x="4" y="5" width="7" height="14" rx="2" fill={fillP} fillOpacity="0.25" stroke={p} />
          <path d="M6 10h3M6 14h3" stroke={p} />
          <path d="M16.5 7l4.5 1.8v3.8c0 3-1.9 5.2-4.5 6.4-2.6-1.2-4.5-3.4-4.5-6.4V8.8L16.5 7z" fill={theme.secondaryHex} fillOpacity="0.4" stroke={s} strokeWidth="1.8" />
        </svg>
      );

    case 'special_power_up':
      // 輝き・星（スパーク）＋拡大上向き矢印
      return (
        <svg {...common}>
          <path d="M9.5 4.5l1.6 4.4 4.4 1.6-4.4 1.6-1.6 4.4-1.6-4.4-4.4-1.6 4.4-1.6 1.6-4.4z" fill={fillP} fillOpacity="0.3" stroke={p} />
          <path d="M18 19.5V10M15 13l3-3 3 3" stroke={s} strokeWidth="2.2" />
        </svg>
      );

    case 'quick_respawn':
      // ストップウォッチ＋早送り矢印
      return (
        <svg {...common}>
          <circle cx="10.5" cy="13.5" r="6.5" fill={fillP} fillOpacity="0.28" stroke={p} />
          <path d="M8.5 4.5h4M10.5 4.5V7M10.5 10.5v3l2 1.2" stroke={p} />
          <path d="M16.5 5.5l2.8 2.5-2.8 2.5M19.8 5.5l2.7 2.5-2.7 2.5" stroke={s} strokeWidth="1.8" />
        </svg>
      );

    case 'quick_super_jump':
      // 放物線のジャンプ軌跡矢印＋加速線
      return (
        <svg {...common}>
          <path d="M4.5 19c1.2-7.5 5.8-12 13.5-13" stroke={p} strokeWidth="2.2" />
          <path d="M14.5 4l4 2-1.8 4" stroke={p} strokeWidth="2.2" />
          <path d="M4 19.5h5" stroke={p} />
          <circle cx="17.5" cy="16.5" r="3.2" fill={s} fillOpacity="0.2" stroke={s} strokeWidth="1.6" />
          <path d="M17.5 14.8v1.7l1.2.8" stroke={s} strokeWidth="1.5" />
        </svg>
      );

    case 'sub_power_up':
      // ボムシルエット＋飛距離を伸ばす上向き矢印
      return (
        <svg {...common}>
          <circle cx="9.5" cy="14" r="5" fill={fillP} fillOpacity="0.28" stroke={p} />
          <path d="M12.5 9.8l1.6-1.6" stroke={p} />
          <path d="M18 18V5.5M15 8.5l3-3 3 3" stroke={s} strokeWidth="2.2" />
        </svg>
      );

    case 'ink_resistance_up':
      // スニーカー／靴シルエット＋足元を守る盾
      return (
        <svg {...common}>
          <path d="M3.5 14.5V9.5l3.2 1.8 2.3-2.3 2.3 2.3h3a2.2 2.2 0 0 1 2.2 2.2v1H3.5z" fill={fillP} fillOpacity="0.26" stroke={p} />
          <path d="M3.5 17h13" stroke={p} />
          <path d="M18.2 10.5l3.3 1.3v2.7c0 2.2-1.3 3.8-3.3 4.7-2-.9-3.3-2.5-3.3-4.7v-2.7l3.3-1.3z" fill={s} fillOpacity="0.22" stroke={s} strokeWidth="1.7" />
        </svg>
      );

    case 'sub_resistance_up':
      // ボムシルエット＋前面で防ぐ十字シールド
      return (
        <svg {...common}>
          <circle cx="8" cy="12.5" r="4.2" fill={fillP} fillOpacity="0.25" stroke={p} />
          <path d="M10.5 8.8l1.5-1.5" stroke={p} />
          <path d="M16.2 5.5l4.8 2v4.6c0 3.5-2 6-4.8 7.4-2.8-1.4-4.8-3.9-4.8-7.4V7.5l4.8-2z" fill={theme.secondaryHex} fillOpacity="0.3" stroke={s} strokeWidth="1.9" />
          <path d="M16.2 9.8v4.8M13.8 12.2h4.8" stroke={s} strokeWidth="1.8" />
        </svg>
      );

    case 'intensify_action':
      // 跳躍アーク矢印＋星マーク
      return (
        <svg {...common}>
          <path d="M4.5 17.5c2-7 8-9.5 13-5.5" stroke={p} strokeWidth="2.2" />
          <path d="M14.5 13.5l3.5-1-1-3.5" stroke={p} strokeWidth="2.2" />
          <path d="M16.5 4.2l1 2.4 2.5.8-2.5.8-1 2.4-1-2.4-2.5-.8 2.5-.8 1-2.4z" fill={s} stroke={s} strokeWidth="1.1" />
          <path d="M4.5 19.5h15" stroke={s} strokeOpacity="0.45" strokeWidth="1.6" />
        </svg>
      );

    // ===== 部位専用12種 =====
    case 'opening_gambit':
      // スタートフラッグ＋上向き加速矢印
      return (
        <svg {...common}>
          <path d="M5.5 19.5V5" stroke={p} strokeWidth="2" />
          <path d="M5.5 5.5l8 3.5-8 3.5V5.5z" fill={fillP} fillOpacity="0.35" stroke={p} />
          <path d="M18 19V8.5M15 11.5l3-3 3 3" stroke={s} strokeWidth="2.2" />
        </svg>
      );

    case 'last_ditch_effort':
      // 終盤セクター強調の時計ダイヤル＋上向き矢印
      return (
        <svg {...common}>
          <circle cx="10.5" cy="12.5" r="6.8" fill={fillP} fillOpacity="0.2" stroke={p} />
          <path d="M10.5 12.5V5.7a6.8 6.8 0 0 1 6.8 6.8h-6.8z" fill={s} fillOpacity="0.4" stroke={s} strokeWidth="1.4" />
          <path d="M19.5 18.5V9M17 11.5L19.5 9l2.5 2.5" stroke={s} strokeWidth="2" />
        </svg>
      );

    case 'tenacity':
      // 逆風・劣勢から立ち上がる強い上向き矢印＋星
      return (
        <svg {...common}>
          <path d="M4 17l5-4 4 2.5 6.5-8.5" stroke={p} strokeWidth="2.2" />
          <path d="M15 7h4.5v4.5" stroke={p} strokeWidth="2.2" />
          <path d="M7.5 4.5l1 2.2 2.2 1-2.2 1-1 2.2-1-2.2-2.2-1 2.2-1 1-2.2z" fill={s} stroke={s} strokeWidth="1.1" />
        </svg>
      );

    case 'comeback':
      // Uターン復帰矢印＋上向きブースト矢印
      return (
        <svg {...common}>
          <path d="M6 18V10a5 5 0 0 1 10 0v5.5" stroke={p} strokeWidth="2.2" />
          <path d="M13 13l3 3 3-3" stroke={p} strokeWidth="2.2" />
          <path d="M6 19.5h4.5" stroke={p} />
          <path d="M19.5 11.5V4.5M17.2 6.8L19.5 4.5l2.3 2.3" stroke={s} strokeWidth="2" />
        </svg>
      );

    case 'ninja_squid':
      // 波線＋斜線入りの目（モノクロ隠密）
      return (
        <svg {...common}>
          <path d="M4 10.5c2.2-3.2 5-4.8 8-4.8s5.8 1.6 8 4.8c-2.2 3.2-5 4.8-8 4.8s-5.8-1.6-8-4.8z" stroke={p} />
          <circle cx="12" cy="10.5" r="2" fill={s} stroke="none" />
          <path d="M5 15.5l14-10" stroke={p} strokeWidth="2.1" />
          <path d="M4 19.5c2-1.6 4-1.6 6 0s4 1.6 6 0 4-1.6 4 0" stroke={s} strokeWidth="1.8" />
        </svg>
      );

    case 'haunt':
      // 照準クロスヘア＋カウンター矢印
      return (
        <svg {...common}>
          <circle cx="11" cy="12" r="6" fill={fillP} fillOpacity="0.16" stroke={p} />
          <path d="M11 4v3M11 17v3M3 12h3M16 12h3" stroke={p} />
          <circle cx="11" cy="12" r="1.8" fill={p} stroke="none" />
          <path d="M16.5 18.5l4-4M17 14.5h3.5V18" stroke={s} strokeWidth="2.1" />
        </svg>
      );

    case 'thermal_ink':
      // レーダー同心円＋中央検知ドット
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8" fill={fillP} fillOpacity="0.16" stroke={p} />
          <circle cx="12" cy="12" r="4.5" stroke={s} strokeWidth="1.8" />
          <path d="M12 12l5.2-5.2" stroke={s} strokeWidth="2" />
          <circle cx="12" cy="12" r="2" fill={p} stroke="none" />
        </svg>
      );

    case 'respawn_punisher':
      // 砂時計タイマー＋×ペナルティ印
      return (
        <svg {...common}>
          <path d="M5 4.5h9M5 19.5h9M6.5 4.5v2.5l3 4.5 3-4.5V4.5M6.5 19.5V17l3-4.5 3 4.5v2.5" fill={fillP} fillOpacity="0.2" stroke={p} />
          <path d="M15.5 9.5l5 5M20.5 9.5l-5 5" stroke={s} strokeWidth="2.3" />
        </svg>
      );

    case 'ability_doubler':
      // 3つのドット＋幾何学「×2」表現
      return (
        <svg {...common}>
          <circle cx="6" cy="7.5" r="1.8" fill={p} stroke="none" />
          <circle cx="11" cy="7.5" r="1.8" fill={p} stroke="none" />
          <circle cx="16" cy="7.5" r="1.8" fill={p} stroke="none" />
          <path d="M5.5 13.5l4 4M9.5 13.5l-4 4" stroke={s} strokeWidth="2.1" />
          <path d="M13 13.5c0-1.3 1-2.2 2.4-2.2s2.4.9 2.4 2.1c0 1-.6 1.7-1.6 2.3L13 18h5.2" stroke={s} strokeWidth="2.1" />
        </svg>
      );

    case 'stealth_jump':
      // 着地マーカー（リング）＋斜線入りの目（隠し着地）
      return (
        <svg {...common}>
          <path d="M5 10c2-2.8 4.4-4.2 7-4.2s5 1.4 7 4.2c-2 2.8-4.4 4.2-7 4.2S7 12.8 5 10z" stroke={p} />
          <path d="M6 14.2l12-8.4" stroke={p} strokeWidth="2.1" />
          <ellipse cx="12" cy="18.2" rx="6.5" ry="2.2" stroke={s} strokeDasharray="3 2" strokeWidth="1.8" />
        </svg>
      );

    case 'object_shredder':
      // ひび割れ・砕けるブロック破壊マーク
      return (
        <svg {...common}>
          <rect x="4.5" y="4.5" width="15" height="15" rx="2.5" fill={fillP} fillOpacity="0.28" stroke={p} />
          <path d="M10 4.5l2.5 5-2.2 3.2 3.2 6.8" stroke={s} strokeWidth="2.2" />
          <path d="M12.5 9.5l3.5-1.5M10.3 12.7l-3.3 1.3" stroke={s} strokeWidth="1.7" />
        </svg>
      );

    case 'drop_roller':
      // 着地ポイント＋前転・回転矢印
      return (
        <svg {...common}>
          <path d="M17.5 11.5a5.8 5.8 0 1 1-5.8-5.8c2.2 0 4.1 1.2 5.1 3" stroke={p} strokeWidth="2.2" />
          <path d="M17.5 5v4h-4" stroke={s} strokeWidth="2.2" />
          <path d="M4.5 19.5h15" stroke={s} strokeWidth="2" />
          <circle cx="11.7" cy="19.5" r="1.4" fill={p} stroke="none" />
        </svg>
      );
  }
}
