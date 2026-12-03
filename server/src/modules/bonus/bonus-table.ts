import type {
  BonusApplication,
  BonusDeanStatus,
  BonusStatus,
} from '@prisma/client';
import type { LinkList } from '../event/registration-table';

/** A status cell painted in its color, in the Google sheet and in Excel. */
export interface Tinted {
  text: string;
  tint: keyof typeof TINTS;
}

export type BonusCell = string | number | LinkList | Tinted;

/** Background and text colors (hex) of status cells. */
export const TINTS = {
  green: { bg: '#d3f8e2', fg: '#0b8043' },
  red: { bg: '#fde7e9', fg: '#c5221f' },
  orange: { bg: '#ffe8cc', fg: '#a14d00' },
  blue: { bg: '#e8f0fe', fg: '#1a56db' },
};

export interface BonusRoles {
  starosta?: string;
  deputy?: string;
  curator?: string;
  council?: string[];
  councilOther?: string;
}

/** "Староста ІП-31 · Куратор ІП-51 · Студрада: Медіа, Інше (Спорт)". */
export function rolesText(raw: unknown): string {
  const roles = (raw ?? {}) as BonusRoles;
  const council = (roles.council ?? []).map((d) =>
    d === 'Інше' && roles.councilOther ? `Інше (${roles.councilOther})` : d,
  );
  return [
    roles.starosta && `Староста ${roles.starosta}`,
    roles.deputy && `Заступник старости ${roles.deputy}`,
    roles.curator && `Куратор ${roles.curator}`,
    council.length && `Студрада: ${council.join(', ')}`,
  ]
    .filter(Boolean)
    .join(' · ');
}

const KYIV_TIME = new Intl.DateTimeFormat('uk-UA', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'Europe/Kyiv',
});

export const STATUS_CELL: Record<BonusStatus, Tinted> = {
  NEW: { text: 'нова', tint: 'blue' },
  APPROVED: { text: 'підтверджено', tint: 'green' },
  REJECTED: { text: 'відхилено', tint: 'red' },
};

export const DEAN_CELL: Record<BonusDeanStatus, Tinted> = {
  PENDING: { text: 'не внесено', tint: 'red' },
  ENTERED: { text: 'внесено', tint: 'green' },
  PROBLEM: { text: 'проблема', tint: 'orange' },
};

/** Header widths in pixels, for the Google sheet. */
export const APPLICATION_COLUMNS: [string, number][] = [
  ['Подано', 120],
  ['ПІБ', 230],
  ['Група', 80],
  ['Telegram', 140],
  ['Ролі', 220],
  ['Просить', 70],
  ['Обґрунтування', 420],
  ['Файли', 220],
  ['Статус', 110],
  ['Підтверджено', 100],
  ['База деканату', 110],
  ['Коментар', 260],
];

/**
 * Students' applications (not the rows the presidium added), oldest first,
 * as the Excel export and the Google sheet show them. Files link to the site.
 */
export function applicationsTable(
  rows: BonusApplication[],
  webUrl: string,
): BonusCell[][] {
  const site = webUrl.replace(/\/+$/, '');
  return [
    APPLICATION_COLUMNS.map(([title]) => title),
    ...rows
      .filter((r) => !r.addedBy)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
      .map((r) => {
        const files = r.files as { url: string; name: string }[];
        return [
          KYIV_TIME.format(r.createdAt),
          r.fullName,
          r.group,
          r.telegramTag ?? '',
          rolesText(r.roles),
          r.requested ?? '',
          r.reason,
          files.length
            ? {
                links: files.map((f) => ({ label: f.name, uri: site + f.url })),
              }
            : '',
          STATUS_CELL[r.status],
          r.points ?? '',
          r.status === 'APPROVED' ? DEAN_CELL[r.deanStatus] : '',
          r.note ?? '',
        ];
      }),
  ];
}
