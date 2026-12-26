import type { GearSlot } from '../../types/gear';

interface SlotIconProps {
  slot: GearSlot;
  className?: string;
}

/**
 * ギア部位を示す完全オリジナルの幾何学SVGアイコン（3種）
 */
export function SlotIcon({ slot, className = 'h-5 w-5' }: SlotIconProps) {
  switch (slot) {
    case 'head':
      // シンプルなキャップの幾何学シルエット
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className={className}
        >
          <path d="M5 15a7 7 0 0 1 14 0" />
          <path d="M4 15h17" />
          <path d="M16 15h4.5a1.5 1.5 0 0 1 0 3H5a1 1 0 0 1-1-1v-2" />
          <circle cx="12" cy="7.5" r="1" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'clothing':
      // シンプルなTシャツの幾何学シルエット
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className={className}
        >
          <path d="M8 5l-4 3 2.5 3.5L8 10.5V19h8v-8.5l1.5 1L20 8l-4-3" />
          <path d="M9.5 5a2.5 2.5 0 0 0 5 0" />
        </svg>
      );
    case 'shoes':
      // シンプルなスニーカーの幾何学シルエット
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className={className}
        >
          <path d="M4 16v-6l4 2 3-3 3 3h4a3 3 0 0 1 3 3v1a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" />
          <path d="M4 15.5h17" />
        </svg>
      );
  }
}
