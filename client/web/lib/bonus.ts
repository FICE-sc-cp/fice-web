import { request, type AnswerFile } from '@/lib/api';
import { isFiceGroup, LATIN_TO_CYRILLIC, parseKpiGroup } from '@/lib/kpi-groups';
import { plural } from '@/lib/utils';

export const MAX_POINTS = 20;
export const MAX_FILES = 10;

/** Student council departments a member picks (the server checks the same list). */
export const COUNCIL_DEPARTMENTS = ['Проєктний', 'Медіа', 'Мерч', 'ДЯО', 'Партнерка', 'Абітка'];

/** The groups a starosta, deputy or curator is of; a council member's departments. */
export interface BonusRoles {
  starosta?: string;
  deputy?: string;
  curator?: string;
  council?: string[];
  /** «Інше» with its name: only in applications sent before the list lost it. */
  councilOther?: string;
}

/** The roles as labels: "Староста ІП-31", "Студрада: Медіа, Інше (Спорт)". */
export function roleLabels(roles: BonusRoles | null | undefined): string[] {
  const r = roles ?? {};
  const council = (r.council ?? []).map((d) => (d === 'Інше' && r.councilOther ? `Інше (${r.councilOther})` : d));
  return [
    r.starosta && `Староста ${r.starosta}`,
    r.deputy && `Заступник старости ${r.deputy}`,
    r.curator && `Куратор ${r.curator}`,
    council.length ? `Студрада: ${council.join(', ')}` : '',
  ].filter((label): label is string => !!label);
}

/** The form's department names and the site's department slugs (the server keeps the same). */
export const DEPARTMENT_SLUG: Record<string, string> = {
  Проєктний: 'projects',
  Медіа: 'media',
  Мерч: 'merch',
  ДЯО: 'education',
  Партнерка: 'partnerships',
  Абітка: 'applicants',
};
export const departmentName = (slug: string) =>
  Object.keys(DEPARTMENT_SLUG).find((name) => DEPARTMENT_SLUG[name] === slug) ?? slug;

export const MAX_TOTAL = 20;

export interface ScorePart {
  part: string;
  label: string;
  max: number;
}

/**
 * What an application is scored on (as the server counts it): its roles by
 * the presidium, each ticked department by its head, and "other" help.
 */
export function partsOf(roles: BonusRoles | null | undefined): ScorePart[] {
  const r = roles ?? {};
  const parts: ScorePart[] = [];
  if (r.starosta) parts.push({ part: 'starosta', label: 'Староста', max: 7 });
  if (r.deputy) parts.push({ part: 'deputy', label: 'Заступник старости', max: 5 });
  if (r.curator) parts.push({ part: 'curator', label: 'Куратор', max: 10 });
  for (const name of r.council ?? []) {
    const slug = DEPARTMENT_SLUG[name];
    if (slug) parts.push({ part: `dept:${slug}`, label: `Департамент «${name}»`, max: MAX_TOTAL });
  }
  parts.push({ part: 'other', label: 'Інша допомога', max: MAX_TOTAL });
  return parts;
}

/** The sum, from 0 to 20: "other" may be negative to cut it down. */
export const totalOf = (points: number[]) => Math.max(0, Math.min(MAX_TOTAL, points.reduce((a, b) => a + b, 0)));
export const minOf = (part: string) => (part === 'other' ? -MAX_TOTAL : 0);

/**
 * What the presidium writes into the dean's database: the facts behind the
 * parts that got points ("Староста групи ІК-32; член департаменту «Медіа»").
 */
export function justification(roles: BonusRoles | null | undefined, scores: { part: string; points: number }[]): string {
  const r = roles ?? {};
  const fact = (part: string) => {
    if (part === 'starosta') return `староста групи ${r.starosta ?? ''}`.trim();
    if (part === 'deputy') return `заступник старости групи ${r.deputy ?? ''}`.trim();
    if (part === 'curator') return `куратор ${(r.curator ?? '').includes(',') ? 'груп' : 'групи'} ${r.curator ?? ''}`.trim();
    if (part.startsWith('dept:')) return `член департаменту «${departmentName(part.slice(5))}»`;
    return 'допомога Студраді';
  };
  const order = partsOf(r).map((p) => p.part);
  const text = scores
    .filter((s) => s.points > 0)
    .sort((a, b) => order.indexOf(a.part) - order.indexOf(b.part))
    .map((s) => fact(s.part))
    .join('; ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Department parts nobody has scored yet: "Медіа, Мерч". */
export const waitingFor = (entry: Pick<BonusEntry, 'roles' | 'scores'>) =>
  partsOf(entry.roles)
    .filter((p) => p.part.startsWith('dept:') && !entry.scores.some((s) => s.part === p.part))
    .map((p) => departmentName(p.part.slice(5)));

export type BonusStatus = 'NEW' | 'APPROVED' | 'REJECTED';
export type DeanStatus = 'PENDING' | 'ENTERED' | 'PROBLEM';

export interface BonusForm {
  fullName: string;
  group: string;
  telegramTag: string;
  points: number;
  reason: string;
  files: AnswerFile[];
  roles: BonusRoles;
}

export interface BonusEntry {
  id: string;
  fullName: string;
  group: string;
  telegramTag: string | null;
  /** Asked for in the form; null on a row the presidium added. */
  requested: number | null;
  reason: string;
  files: AnswerFile[];
  roles: BonusRoles;
  /** Points per part (see partsOf); an approved application's points are their sum. */
  scores: { part: string; points: number; setBy: string }[];
  /** Given to a department head: departments they can redirect it to (the applicant mixed them up). */
  moveTo?: string[];
  status: BonusStatus;
  points: number | null;
  note: string | null;
  deanStatus: DeanStatus;
  /** Tag of who added the row; null = a student's application. */
  addedBy: string | null;
  reviewedBy: string | null;
  createdAt: string;
}

export interface BonusAdminEntry {
  telegramTag: string;
  signedIn: boolean;
  addedBy: string;
  /** Set: they only score this department. */
  departmentSlug: string | null;
}

export interface BonusAdminView {
  me: string;
  /** Everything; false: a department head who only scores their departments. */
  isAdmin: boolean;
  isPresidium: boolean;
  /** Slugs of the departments this person scores. */
  departments: string[];
  /** People the presidium let in; empty for everyone else. */
  admins: BonusAdminEntry[];
  open: boolean;
  items: BonusEntry[];
  /** The Google spreadsheet applications are mirrored to, when one is set up. */
  sheetUrl: string | null;
}

export type EntryPatch = Partial<
  Pick<BonusEntry, 'status' | 'points' | 'deanStatus' | 'fullName' | 'group' | 'reason'> & {
    requested: number;
    note: string;
    telegramTag: string;
  }
>;

export interface NewEntry {
  fullName: string;
  group: string;
  telegramTag?: string;
  points: number;
  reason?: string;
}

const json = (method: string, headers: Record<string, string>, body?: unknown) => ({
  method,
  headers: { 'Content-Type': 'application/json', ...headers },
  body: body === undefined ? undefined : JSON.stringify(body),
});

export const bonusApi = {
  status: () => request<{ open: boolean }>('/bonus'),
  submit: (form: BonusForm) => request<{ id: string }>('/bonus', json('POST', {}, form)),
};

/** Presidium calls, signed with the Telegram Login Widget data (`dev`: see devQuery). */
export function bonusAdminApi(login: string, dev = '') {
  const auth: Record<string, string> = login ? { 'x-telegram-login': login } : {};
  const call = <T>(method: string, path: string, body?: unknown) =>
    request<T>(`/bonus/admin${path}${dev}`, json(method, auth, body));
  return {
    view: () => call<BonusAdminView>('GET', ''),
    setOpen: (open: boolean) => call<{ open: boolean }>('PATCH', '/settings', { open }),
    add: (entry: NewEntry) => call<BonusEntry>('POST', '/entries', entry),
    update: (id: string, patch: EntryPatch) => call<BonusEntry>('PATCH', `/entries/${id}`, patch),
    remove: (id: string) => call<{ id: string }>('DELETE', `/entries/${id}`),
    addAdmin: (telegramTag: string, departmentSlug?: string) =>
      call<BonusAdminEntry[]>('POST', '/admins', { telegramTag, departmentSlug }),
    move: (id: string, from: string, to: string) =>
      call<{ id: string; movedTo: string }>('POST', `/entries/${id}/move`, { from, to }),
    setScore: (id: string, part: string, points: number | null) =>
      call<BonusEntry>('PUT', `/entries/${id}/scores/${encodeURIComponent(part)}`, { points }),
    removeAdmin: (telegramTag: string) =>
      call<BonusAdminEntry[]>('DELETE', `/admins/${encodeURIComponent(telegramTag)}`),
    setDean: (ids: string[], deanStatus: DeanStatus) =>
      call<{ count: number }>('PATCH', '/dean', { ids, deanStatus }),
  };
}

export type BonusAdminApi = ReturnType<typeof bonusAdminApi>;

/** One person across their rows: lower-case name with one kind of apostrophe, and the group. */
export const personKey = (e: Pick<BonusEntry, 'fullName' | 'group'>) =>
  `${e.fullName.toLowerCase().replace(/[’ʼ`']/g, "'").replace(/\s+/g, ' ').trim()}|${e.group}`;

/** 1 бал, 2 бали, 5 балів. */
export const points = (n: number) => plural(n, ['бал', 'бали', 'балів']);

/** A Ukrainian name word; parts joined by an apostrophe or a hyphen (Мар'яна, Квітка-Основʼяненко). */
const UA_WORD = /^[А-ЩЬЮЯҐЄІЇа-щьюяґєії]+(?:['’ʼ`-][А-ЩЬЮЯҐЄІЇа-щьюяґєії]+)*$/;

/** "Марія", "МакКензі": a part that already looks like a name keeps its letters. */
const capitalize = (part: string) =>
  /^\p{Lu}\p{Ll}/u.test(part) ? part : part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();

/** As the server saves it: Latin look-alikes made Cyrillic, шевченко / ШЕВЧЕНКО → Шевченко. */
export function cleanFullName(raw: string): string {
  return raw
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => [...word].map((ch) => LATIN_TO_CYRILLIC[ch] ?? ch).join('').split('-').map(capitalize).join('-'))
    .join(' ');
}

export function fullNameProblem(raw: string): string | null {
  const words = cleanFullName(raw).split(' ').filter(Boolean);
  if (words.length < 2) return 'Вкажи прізвище, імʼя та по батькові';
  if (words.length > 4 || !words.every((word) => UA_WORD.test(word))) {
    return 'Напиши ПІБ повністю українськими літерами, без скорочень і цифр';
  }
  return null;
}

/** "ІО-44, ІІ-53": the groups a curator names, comma-separated. */
export const groupList = (raw: string) =>
  raw
    .split(/[,;]+/)
    .map((part) => part.trim())
    .filter(Boolean);

export function groupProblem(raw: string): string | null {
  const parsed = parseKpiGroup(raw);
  if (!parsed.valid) return 'Шифр групи у форматі ІП-31';
  if (!isFiceGroup(parsed)) return `Приймаємо лише групи ФІОТ, а ${parsed.normalized} — не з ФІОТ`;
  return null;
}
