import { ApiError, request, type AnswerFile } from '@/lib/api';
import { isFiceGroup, LATIN_TO_CYRILLIC, parseKpiGroup } from '@/lib/kpi-groups';
import { saveFile } from '@/lib/shari';
import { plural } from '@/lib/utils';

export const MAX_POINTS = 20;
export const MAX_FILES = 10;

/** Student council departments a member picks (the server checks the same list). */
export const COUNCIL_DEPARTMENTS = ['Проєктний', 'Медіа', 'Мерч', 'ДЯО', 'Партнерка', 'Абітка', 'Інше'];

/** The groups a starosta, deputy or curator is of; a council member's departments. */
export interface BonusRoles {
  starosta?: string;
  deputy?: string;
  curator?: string;
  council?: string[];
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
}

export interface BonusAdminView {
  me: string;
  isPresidium: boolean;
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
    addAdmin: (telegramTag: string) => call<BonusAdminEntry[]>('POST', '/admins', { telegramTag }),
    removeAdmin: (telegramTag: string) =>
      call<BonusAdminEntry[]>('DELETE', `/admins/${encodeURIComponent(telegramTag)}`),
    setDean: (ids: string[], deanStatus: DeanStatus) =>
      call<{ count: number }>('PATCH', '/dean', { ids, deanStatus }),
    exportXlsx: async () => {
      const res = await fetch(`/api-proxy/bonus/admin/export${dev}`, { headers: auth, cache: 'no-store' });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new ApiError(data?.message ?? 'Не вдалося завантажити файл', res.status);
      }
      const blob = await res.blob();
      saveFile(new File([blob], `dodatkovi-baly-${new Date().toISOString().slice(0, 10)}.xlsx`, { type: blob.type }));
    },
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

export function groupProblem(raw: string): string | null {
  const parsed = parseKpiGroup(raw);
  if (!parsed.valid) return 'Шифр групи у форматі ІП-31';
  if (!isFiceGroup(parsed)) return `Приймаємо лише групи ФІОТ, а ${parsed.normalized} — не з ФІОТ`;
  return null;
}
