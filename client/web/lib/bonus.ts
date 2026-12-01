import { ApiError, request, type AnswerFile } from '@/lib/api';
import { saveFile } from '@/lib/shari';
import { plural } from '@/lib/utils';

export const MAX_POINTS = 20;
export const MAX_FILES = 10;

export type BonusStatus = 'NEW' | 'APPROVED' | 'REJECTED';
export type DeanStatus = 'PENDING' | 'ENTERED' | 'PROBLEM';

export interface BonusForm {
  fullName: string;
  group: string;
  telegramTag: string;
  points: number;
  reason: string;
  files: AnswerFile[];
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
  status: BonusStatus;
  points: number | null;
  note: string | null;
  deanStatus: DeanStatus;
  /** Tag of who added the row; null = a student's application. */
  addedBy: string | null;
  reviewedBy: string | null;
  createdAt: string;
}

export interface BonusAdminView {
  me: string;
  open: boolean;
  items: BonusEntry[];
}

export type EntryPatch = Partial<
  Pick<BonusEntry, 'status' | 'points' | 'deanStatus' | 'fullName' | 'group'> & {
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
