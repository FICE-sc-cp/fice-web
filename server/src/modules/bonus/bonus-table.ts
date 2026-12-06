import type {
  BonusApplication,
  BonusDeanStatus,
  BonusStatus,
} from '@prisma/client';
import type { LinkList } from '../event/registration-table';

/** A status cell painted in its color in the Google sheet. */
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

/** The form's department names and the site's department slugs. */
export const DEPARTMENT_SLUG: Record<string, string> = {
  Проєктний: 'projects',
  Медіа: 'media',
  Мерч: 'merch',
  ДЯО: 'education',
  Партнерка: 'partnerships',
  Абітка: 'applicants',
};

export const MAX_TOTAL = 20;
const ROLE_PARTS = {
  starosta: { label: 'Староста', max: 7 },
  deputy: { label: 'Заступник старости', max: 5 },
  curator: { label: 'Куратор', max: 10 },
} as const;

export interface ScorePart {
  part: string;
  label: string;
  max: number;
}

/**
 * What an application is scored on: its roles (by the presidium), each
 * council department it ticked (by that department's head, part
 * dept:<slug>) and "other" help (by the presidium) that anyone can have.
 */
export function partsOf(raw: unknown): ScorePart[] {
  const roles = (raw ?? {}) as BonusRoles;
  const parts: ScorePart[] = [];
  for (const key of ['starosta', 'deputy', 'curator'] as const) {
    if (roles[key]) parts.push({ part: key, ...ROLE_PARTS[key] });
  }
  for (const name of roles.council ?? []) {
    const slug = DEPARTMENT_SLUG[name];
    if (slug) {
      parts.push({ part: `dept:${slug}`, label: name, max: MAX_TOTAL });
    }
  }
  parts.push({ part: 'other', label: 'Інша допомога', max: MAX_TOTAL });
  return parts;
}

export const departmentNameOf = (slug: string) =>
  Object.keys(DEPARTMENT_SLUG).find((name) => DEPARTMENT_SLUG[name] === slug);

/** Departments an application can be redirected to: those it doesn't have yet. */
export function moveTargets(raw: unknown): string[] {
  const council = ((raw ?? {}) as BonusRoles).council ?? [];
  return Object.entries(DEPARTMENT_SLUG)
    .filter(([name]) => !council.includes(name))
    .map(([, slug]) => slug);
}

/** The reasoning with the form's line about department `from` now about `to`. */
export function movedReason(reason: string, from: string, to: string): string {
  const line = new RegExp(
    `^(\\s*(?:Член департаменту|У департаменті) «)${from}(»)`,
  );
  return reason
    .split('\n')
    .map((text) => text.replace(line, `$1${to}$2`))
    .join('\n');
}

/** Reasoning lines the form wrote about a role (any version of the form). */
const ROLE_LINE =
  /^(Староста групи|Заступник старости групи|Куратор груп|Як староста|Як заступник|Як куратор|Член Студради|У Студраді)/;
const DEPARTMENT_LINE = /^(?:Член департаменту|У департаменті) «([^»]+)»/;

/**
 * What a department head sees of an application: only their departments
 * (no roles, no other departments, not even in the reasoning lines the form
 * wrote), only their parts' points, and nothing of the request or the
 * presidium's notes. They score their department on its own.
 */
export function forHead<
  T extends Pick<
    BonusApplication,
    'roles' | 'reason' | 'requested' | 'note' | 'reviewedBy'
  > & { scores: { part: string }[] },
>(row: T, departments: string[]): T & { moveTo: string[] } {
  const mine = (name: string) => departments.includes(DEPARTMENT_SLUG[name]);
  const council = ((row.roles as BonusRoles).council ?? []).filter(mine);
  const elsewhere = (line: string) => {
    const text = line.trim();
    const department = DEPARTMENT_LINE.exec(text)?.[1];
    return ROLE_LINE.test(text) || (!!department && !mine(department));
  };
  return {
    ...row,
    roles: { council },
    reason: row.reason
      .split('\n')
      .filter((line) => !elsewhere(line))
      .join('\n')
      .trim(),
    scores: row.scores.filter(
      (s) =>
        s.part.startsWith('dept:') && departments.includes(s.part.slice(5)),
    ),
    requested: null,
    note: null,
    reviewedBy: null,
    // Where a head may send it, if the applicant mixed up the departments.
    moveTo: moveTargets(row.roles),
  };
}

/** The sum of the parts, from 0 to 20 ("other" may be negative to cut it down). */
export const totalOf = (scores: { points: number }[]) =>
  Math.max(
    0,
    Math.min(
      MAX_TOTAL,
      scores.reduce((sum, s) => sum + s.points, 0),
    ),
  );

/** "Староста 5 · Куратор 10 · Медіа 5". */
export function scoresText(
  raw: unknown,
  scores: { part: string; points: number }[],
): string {
  const labels = new Map(partsOf(raw).map((p) => [p.part, p.label]));
  return scores
    .map((s) => `${labels.get(s.part) ?? s.part} ${s.points}`)
    .join(' · ');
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
  ['Складові', 220],
  ['Обґрунтування', 420],
  ['Файли', 220],
  ['Статус', 110],
  ['Підтверджено', 100],
  ['База деканату', 110],
  ['Коментар', 260],
];

/**
 * Students' applications (not the rows the presidium added), oldest first,
 * as the Google sheet shows them. Files link to the site.
 */
export function applicationsTable(
  rows: (BonusApplication & { scores?: { part: string; points: number }[] })[],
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
          scoresText(r.roles, r.scores ?? []),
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
