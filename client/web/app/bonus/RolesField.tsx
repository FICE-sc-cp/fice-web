'use client';

import { COUNCIL_DEPARTMENTS, groupList } from '@/lib/bonus';
import { parseKpiGroup } from '@/lib/kpi-groups';
import { cn } from '@/lib/utils';

export type RoleKey = 'starosta' | 'deputy' | 'curator' | 'council';
export type RoleErrors = Partial<Record<'curator' | 'council' | 'councilOther', string>>;

/** A starosta's or deputy's group is the student's own; only a curator names one. */
export interface RolesValue {
  on: Record<RoleKey, boolean>;
  curator: string;
  council: string[];
  other: string;
}

export const NO_ROLES: RolesValue = {
  on: { starosta: false, deputy: false, curator: false, council: false },
  curator: '',
  council: [],
  other: '',
};

const ROLES: { key: RoleKey; title: string }[] = [
  { key: 'starosta', title: 'Староста' },
  { key: 'deputy', title: 'Заступник старости' },
  { key: 'curator', title: 'Куратор' },
  { key: 'council', title: 'Член Студради' },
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
  /** The student's own group: the one they are starosta or deputy of. */
  ownGroup: string;
}) {
  const own = parseKpiGroup(ownGroup);
  const toggle = (key: RoleKey) => onChange({ ...value, on: { ...value.on, [key]: !value.on[key] } });
  const department = (name: string) =>
    onChange({
      ...value,
      council: value.council.includes(name) ? value.council.filter((d) => d !== name) : [...value.council, name],
    });

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {ROLES.map(({ key, title }) => {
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
            {on && (key === 'starosta' || key === 'deputy') && own.valid && (
              <p className="mt-1.5 pl-9 text-xs text-subtle">групи {own.normalized}</p>
            )}
            {on && key === 'curator' && (
              <div className="mt-3 flex flex-col gap-1 pl-9">
                <input
                  aria-label="Групи, які ти куруєш"
                  placeholder="Група, яку куруєш (кілька — через кому)"
                  value={value.curator}
                  maxLength={60}
                  onChange={(e) => onChange({ ...value, curator: e.target.value })}
                  onBlur={() => {
                    const groups = groupList(value.curator).map((g) => parseKpiGroup(g));
                    if (groups.length && groups.every((g) => g.valid)) {
                      onChange({ ...value, curator: groups.map((g) => g.normalized).join(', ') });
                    }
                  }}
                  aria-invalid={errors.curator ? true : undefined}
                  className={cn(small, errors.curator ? 'border-brand-red' : 'border-border')}
                />
                {errors.curator && <span className="text-xs font-medium text-brand-red">{errors.curator}</span>}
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
