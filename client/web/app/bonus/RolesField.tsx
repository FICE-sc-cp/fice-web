'use client';

import { COUNCIL_DEPARTMENTS } from '@/lib/bonus';
import { parseKpiGroup } from '@/lib/kpi-groups';
import { cn } from '@/lib/utils';

export type GroupRole = 'starosta' | 'deputy' | 'curator';
export type RoleKey = GroupRole | 'council';
export type RoleErrors = Partial<Record<RoleKey | 'councilOther', string>>;

export interface RolesValue {
  on: Record<RoleKey, boolean>;
  groups: Record<GroupRole, string>;
  council: string[];
  other: string;
}

export const NO_ROLES: RolesValue = {
  on: { starosta: false, deputy: false, curator: false, council: false },
  groups: { starosta: '', deputy: '', curator: '' },
  council: [],
  other: '',
};

const ROLES: { key: RoleKey; title: string; hint: string }[] = [
  { key: 'starosta', title: 'Староста', hint: 'Група, де ти староста' },
  { key: 'deputy', title: 'Заступник старости', hint: 'Група, де ти заступник' },
  { key: 'curator', title: 'Куратор', hint: 'Група, яку ти куруєш' },
  { key: 'council', title: 'Член Студради', hint: '' },
];
const RIVAL: Partial<Record<RoleKey, RoleKey>> = { starosta: 'deputy', deputy: 'starosta' };

const Check = () => (
  <svg viewBox="0 0 16 16" aria-hidden className="size-3.5">
    <path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const small =
  'w-full rounded-xl border bg-bg-soft px-3.5 py-2.5 text-sm text-fg outline-none transition-colors placeholder:text-subtle focus:border-brand-cyan';

/** What the student is in the faculty's life: tick cards, each opening what it needs. */
export function RolesField({
  value,
  onChange,
  errors,
  ownGroup,
}: {
  value: RolesValue;
  onChange: (value: RolesValue) => void;
  errors: RoleErrors;
  /** The student's own group, put into a starosta's or deputy's group at once. */
  ownGroup: string;
}) {
  const toggle = (key: RoleKey) => {
    const on = !value.on[key];
    const groups = { ...value.groups };
    if (on && key !== 'council' && key !== 'curator' && !groups[key]) {
      const own = parseKpiGroup(ownGroup);
      if (own.valid) groups[key] = own.normalized;
    }
    onChange({ ...value, on: { ...value.on, [key]: on }, groups });
  };
  const department = (name: string) =>
    onChange({
      ...value,
      council: value.council.includes(name) ? value.council.filter((d) => d !== name) : [...value.council, name],
    });

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {ROLES.map(({ key, title, hint }) => {
        const on = value.on[key];
        const rival = RIVAL[key];
        const blocked = !!rival && value.on[rival];
        return (
          <div
            key={key}
            className={cn(
              'rounded-2xl border p-4 transition-colors',
              on ? 'border-brand-green/70 bg-brand-green/[0.07]' : 'border-border bg-surface',
              blocked && 'opacity-50',
            )}
          >
            <label className={cn('flex items-center gap-3', blocked ? 'cursor-not-allowed' : 'cursor-pointer')}>
              <input
                type="checkbox"
                className="peer sr-only"
                checked={on}
                disabled={blocked}
                onChange={() => toggle(key)}
              />
              <span
                className={cn(
                  'flex size-6 shrink-0 items-center justify-center rounded-lg border-2 transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-brand-cyan',
                  on ? 'border-brand-green bg-brand-green text-black' : 'border-white/25 text-transparent',
                )}
              >
                <Check />
              </span>
              <span className="font-bold">{title}</span>
            </label>
            {blocked && (
              <p className="mt-1.5 pl-9 text-xs text-subtle">Староста і заступник — щось одне</p>
            )}
            {on && key !== 'council' && (
              <div className="mt-3 flex flex-col gap-1 pl-9">
                <span className="text-xs font-semibold text-subtle">{hint}</span>
                <input
                  aria-label={hint}
                  placeholder={key === 'curator' ? 'Група, яку куруєш' : 'Група'}
                  value={value.groups[key]}
                  maxLength={20}
                  onChange={(e) => onChange({ ...value, groups: { ...value.groups, [key]: e.target.value } })}
                  onBlur={() => {
                    const parsed = parseKpiGroup(value.groups[key]);
                    if (parsed.valid) onChange({ ...value, groups: { ...value.groups, [key]: parsed.normalized } });
                  }}
                  aria-invalid={errors[key] ? true : undefined}
                  className={cn(small, errors[key] ? 'border-brand-red' : 'border-border')}
                />
                {errors[key] && <span className="text-xs font-medium text-brand-red">{errors[key]}</span>}
              </div>
            )}
          </div>
        );
      })}

      {value.on.council && (
        <div className="flex flex-col gap-3 rounded-2xl border border-brand-green/40 bg-surface p-4 sm:col-span-2">
          <span className="text-sm font-bold text-muted">Твій департамент</span>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Департамент у Студраді">
            {COUNCIL_DEPARTMENTS.map((name) => {
              const picked = value.council.includes(name);
              return (
                <button
                  key={name}
                  type="button"
                  aria-pressed={picked}
                  onClick={() => department(name)}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-sm font-bold transition-colors',
                    picked
                      ? 'border-brand-green bg-brand-green text-black'
                      : 'border-border bg-bg-soft text-muted hover:border-brand-green/60 hover:text-fg',
                  )}
                >
                  {picked && <Check />}
                  {name}
                </button>
              );
            })}
          </div>
          {errors.council && <span className="text-xs font-medium text-brand-red">{errors.council}</span>}
          {value.council.includes('Інше') && (
            <div className="flex flex-col gap-1 sm:max-w-sm">
              <input
                aria-label="Який департамент"
                placeholder="Який саме?"
                value={value.other}
                maxLength={100}
                onChange={(e) => onChange({ ...value, other: e.target.value })}
                aria-invalid={errors.councilOther ? true : undefined}
                className={cn(small, errors.councilOther ? 'border-brand-red' : 'border-border')}
              />
              {errors.councilOther && <span className="text-xs font-medium text-brand-red">{errors.councilOther}</span>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
