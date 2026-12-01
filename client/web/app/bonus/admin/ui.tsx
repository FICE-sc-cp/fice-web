'use client';

import { Fragment } from 'react';
import type { BonusStatus, DeanStatus } from '@/lib/bonus';
import { cn } from '@/lib/utils';

export const fieldClass =
  'w-full rounded-xl border border-border bg-bg-soft px-3.5 py-2.5 text-sm text-fg outline-none transition-colors placeholder:text-subtle focus:border-brand-cyan disabled:opacity-60';

export const STATUS: Record<BonusStatus, { label: string; dot: string; text: string }> = {
  NEW: { label: 'Нова', dot: 'bg-brand-cyan', text: 'text-brand-cyan' },
  APPROVED: { label: 'Підтверджено', dot: 'bg-brand-green', text: 'text-brand-green' },
  REJECTED: { label: 'Відхилено', dot: 'bg-brand-red', text: 'text-brand-red' },
};

export const DEAN: Record<DeanStatus, { label: string; on: string }> = {
  PENDING: { label: 'Не внесено', on: 'bg-white/15 text-fg' },
  ENTERED: { label: 'Внесено', on: 'bg-brand-green text-black' },
  PROBLEM: { label: 'Проблема', on: 'bg-brand-orange text-black' },
};

/** A row of options, one of them on; `count` shows after each label. */
export function Segmented<T extends string>({
  items,
  value,
  onChange,
  size = 'md',
  disabled,
  label,
}: {
  items: readonly { id: T; label: string; count?: number; on?: string }[];
  value: T;
  onChange: (value: T) => void;
  size?: 'sm' | 'md';
  disabled?: boolean;
  label: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="inline-flex flex-wrap gap-1 self-start rounded-2xl border border-border bg-bg-soft p-1"
    >
      {items.map((item) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={disabled}
            onClick={() => !active && onChange(item.id)}
            className={cn(
              'flex items-center gap-1.5 rounded-xl font-bold transition-colors disabled:opacity-50',
              size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3.5 py-2 text-sm',
              active ? (item.on ?? 'bg-fg text-black') : 'text-muted hover:bg-white/[0.06] hover:text-fg',
            )}
          >
            {item.label}
            {item.count !== undefined && (
              <span className={cn('tabular-nums', active ? 'opacity-70' : 'text-subtle')}>{item.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function SmallButton({
  tone = 'plain',
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { tone?: 'plain' | 'green' | 'red' | 'ghost' }) {
  return (
    <button
      type="button"
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-full px-4 py-2 text-sm font-bold transition active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50',
        tone === 'plain' && 'border border-border bg-surface text-fg hover:border-white/40',
        tone === 'green' && 'bg-brand-green text-black hover:bg-[#5cffad]',
        tone === 'red' && 'border border-brand-red/50 text-brand-red hover:bg-brand-red/10',
        tone === 'ghost' && 'text-muted hover:bg-white/[0.06] hover:text-fg',
        className,
      )}
      {...props}
    />
  );
}

const URL_IN_TEXT = /(https?:\/\/[^\s<>"]+[^\s<>".,;:!?)\]])/g;

/** Text with its links clickable: applicants paste links to posts and certificates. */
export function Linkified({ text }: { text: string }) {
  return (
    <>
      {text.split(URL_IN_TEXT).map((part, i) =>
        i % 2 ? (
          <a key={i} href={part} target="_blank" rel="noreferrer" className="break-all font-semibold text-brand-cyan hover:underline">
            {part}
          </a>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        ),
      )}
    </>
  );
}

const DATE = new Intl.DateTimeFormat('uk-UA', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Kyiv',
});
export const when = (iso: string) => DATE.format(new Date(iso));
