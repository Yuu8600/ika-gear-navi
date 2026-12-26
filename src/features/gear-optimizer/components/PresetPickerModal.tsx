import { useState } from 'react';
import { WEAPON_PRESETS } from '../../../data';
import { AbilityBadge, ModalSheet } from '../../../components';
import type { WeaponRole } from '../../../types/gear';

type RoleFilter = 'all' | WeaponRole;

const ROLE_LABELS: Record<RoleFilter, string> = {
  all: 'すべて',
  front: '前衛',
  mid: '中衛',
  back: '後衛',
};

const ROLE_BADGE_STYLES: Record<WeaponRole, string> = {
  front: 'bg-rose-50 text-rose-700 border-rose-200',
  mid: 'bg-cyan-50 text-cyan-700 border-cyan-200',
  back: 'bg-amber-50 text-amber-800 border-amber-200',
};

interface PresetPickerModalProps {
  open: boolean;
  title: string;
  onSelectPreset: (presetId: string) => void;
  onClose: () => void;
}

export function PresetPickerModal({
  open,
  title,
  onSelectPreset,
  onClose,
}: PresetPickerModalProps) {
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');

  const filteredPresets =
    roleFilter === 'all'
      ? WEAPON_PRESETS
      : WEAPON_PRESETS.filter((p) => p.role === roleFilter);

  return (
    <ModalSheet
      open={open}
      title={title}
      subtitle="初心者向けの実戦プリセット（サブ9枠・0.1お守り込み）から選べます"
      onClose={onClose}
    >
      <div className="space-y-3">
        <div
          className="grid grid-cols-4 gap-1.5 rounded-xl bg-slate-100 p-1"
          role="tablist"
          aria-label="ロール絞り込み"
        >
          {(['all', 'front', 'mid', 'back'] as const).map((role) => {
            const active = roleFilter === role;
            return (
              <button
                key={role}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setRoleFilter(role)}
                className={`min-h-[44px] rounded-lg text-xs font-bold transition ${
                  active
                    ? 'bg-white text-cyan-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {ROLE_LABELS[role]}
              </button>
            );
          })}
        </div>

        <div className="space-y-2">
          {filteredPresets.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => {
                onSelectPreset(preset.id);
                onClose();
              }}
              className="flex min-h-[44px] w-full flex-col gap-2 rounded-xl border border-slate-200 bg-white p-3 text-left transition hover:border-cyan-400 hover:bg-cyan-50/40"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-slate-900">
                  {preset.weaponNameJa}
                </span>
                <div className="flex items-center gap-1.5">
                  <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
                    {preset.categoryJa}
                  </span>
                  <span
                    className={`rounded-md border px-1.5 py-0.5 text-[11px] font-bold ${ROLE_BADGE_STYLES[preset.role]}`}
                  >
                    {ROLE_LABELS[preset.role]}
                  </span>
                </div>
              </div>
              <p className="text-xs leading-relaxed text-slate-600">
                {preset.description}
              </p>
              <div className="flex flex-wrap gap-1.5">
                <AbilityBadge abilityId={preset.main.head} size="sm" />
                <AbilityBadge abilityId={preset.main.clothing} size="sm" />
                <AbilityBadge abilityId={preset.main.shoes} size="sm" />
              </div>
            </button>
          ))}
        </div>
      </div>
    </ModalSheet>
  );
}
