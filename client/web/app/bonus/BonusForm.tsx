'use client';

import { useState } from 'react';
import { FileAnswerField } from '@/components/ui/FileAnswerField';
import { Input } from '@/components/ui/Input';
import { Textarea } from '@/components/ui/Textarea';
import type { AnswerFile, EventQuestion } from '@/lib/api';
import {
  MAX_FILES,
  MAX_POINTS,
  bonusApi,
  cleanFullName,
  fullNameProblem,
  groupList,
  groupProblem,
  points as pointsText,
  roleLabels,
  type BonusRoles,
} from '@/lib/bonus';
import { parseKpiGroup } from '@/lib/kpi-groups';
import { cn } from '@/lib/utils';
import { NO_ROLES, RolesField, type RoleErrors, type RolesValue } from './RolesField';

const FILE_QUESTION = { fileKinds: ['IMAGE', 'PDF', 'WORD'], maxFiles: MAX_FILES } as EventQuestion;
const MAX_REASON = 4000;
const USERNAME = /^[a-z][a-z0-9_]{2,30}[a-z0-9]$/i;
const POINTS = Array.from({ length: MAX_POINTS }, (_, i) => i + 1);

const cleanTag = (raw: string) => raw.trim().replace(/^(https?:\/\/)?t\.me\//i, '').replace(/^@+/, '');

type Errors = Partial<Record<'fullName' | 'group' | 'telegramTag' | 'points' | 'reason', string>> & {
  roles?: RoleErrors;
};

type Prompts = Map<string, string>;

/** What a student replaces with their own words on a prompt line. */
const HINT = '[опиши коротко, що робив]';

/** The groups typed so far that are FICE groups, normalized. */
const validGroups = (raw: string) =>
  groupList(raw)
    .map((g) => parseKpiGroup(g))
    .filter((g) => g.valid)
    .map((g) => g.normalized);

/**
 * A line per ticked role or department, keyed by what it is about: a role
 * is a line of its own ("Староста групи ІП-55"), a department the start of
 * one the student finishes ("У департаменті «Мерч»:", put in with HINT).
 */
export function rolePrompts(roles: RolesValue, ownGroup: string): Prompts {
  const own = validGroups(ownGroup)[0];
  const of = (title: string, group?: string) => `${title}${group ? ` ${group}` : ''}`;
  const prompts: Prompts = new Map();
  if (roles.on.starosta) prompts.set('starosta', of('Староста групи', own));
  if (roles.on.deputy) prompts.set('deputy', of('Заступник старости групи', own));
  if (roles.on.curator) {
    const groups = validGroups(roles.curator);
    prompts.set('curator', of(groups.length > 1 ? 'Куратор груп' : 'Куратор групи', groups.join(', ')));
  }
  if (roles.on.council) {
    for (const name of roles.council) {
      const other = roles.other.trim();
      const department = name === 'Інше' ? other : name;
      prompts.set(`council:${name}`, department ? `У департаменті «${department}»:` : 'У Студраді:');
    }
  }
  return prompts;
}

const asksWhat = (key: string) => key.startsWith('council:');

/**
 * The reasoning after the ticks or groups changed: a new line goes at the
 * end (a department's with HINT), a changed one is rewritten in place keeping
 * what follows it, and the line of something unticked goes away while nothing
 * is written there.
 */
export function syncPrompts(reason: string, before: Prompts, after: Prompts): string {
  const lines = reason ? reason.split('\n') : [];
  const at = (prompt: string) => lines.findIndex((line) => line.startsWith(prompt));
  for (const [key, old] of before) {
    const i = at(old);
    if (i < 0) continue;
    const next = after.get(key);
    if (next === undefined) {
      const rest = lines[i].slice(old.length).trim();
      if (!rest || rest === HINT) lines.splice(i, 1);
    } else if (next !== old) {
      lines[i] = next + lines[i].slice(old.length);
    }
  }
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  for (const [key, prompt] of after) {
    if (!before.has(key) && at(prompt) < 0) lines.push(asksWhat(key) ? `${prompt} ${HINT}` : prompt);
  }
  return lines.join('\n');
}

/** A department's line left as it came, or with nothing after it. */
function unfinishedLine(reason: string, prompts: Prompts): string | undefined {
  const lines = reason.split('\n');
  const asked = [...prompts].filter(([key]) => asksWhat(key)).map(([, prompt]) => prompt);
  return asked.find((prompt) =>
    lines.some((line) => {
      if (!line.startsWith(prompt)) return false;
      const rest = line.slice(prompt.length).trim();
      return !rest || rest.includes(HINT);
    }),
  );
}

function rolesProblems(roles: RolesValue): RoleErrors {
  const found: RoleErrors = {};
  if (roles.on.curator) {
    const groups = groupList(roles.curator);
    const problem = groups.length ? groups.map(groupProblem).find(Boolean) : 'Вкажи групу, яку куруєш';
    if (problem) found.curator = problem;
  }
  if (roles.on.council && !roles.council.length) found.council = 'Обери хоча б один департамент';
  if (roles.on.council && roles.council.includes('Інше') && !roles.other.trim()) {
    found.councilOther = 'Напиши, який саме департамент';
  }
  return found;
}

/** Only what is ticked, as the server takes it; a starosta's or deputy's group is their own. */
function rolesPayload(roles: RolesValue, ownGroup: string): BonusRoles {
  const payload: BonusRoles = {};
  const own = parseKpiGroup(ownGroup).normalized;
  if (roles.on.starosta) payload.starosta = own;
  if (roles.on.deputy) payload.deputy = own;
  if (roles.on.curator) {
    payload.curator = groupList(roles.curator)
      .map((g) => parseKpiGroup(g).normalized)
      .join(', ');
  }
  if (roles.on.council) {
    payload.council = roles.council;
    if (roles.council.includes('Інше')) payload.councilOther = roles.other.trim();
  }
  return payload;
}

export function BonusForm() {
  const [fullName, setFullName] = useState('');
  const [group, setGroup] = useState('');
  const [tag, setTag] = useState('');
  const [points, setPoints] = useState(0);
  const [reason, setReason] = useState('');
  const [files, setFiles] = useState<AnswerFile[]>([]);
  const [roles, setRoles] = useState<RolesValue>(NO_ROLES);
  const [uploading, setUploading] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const clear = (field: Exclude<keyof Errors, 'roles'>) =>
    setErrors((found) => (found[field] ? { ...found, [field]: undefined } : found));

  const check = (): Errors => {
    const found: Errors = {};
    const nameError = fullNameProblem(fullName);
    if (nameError) found.fullName = nameError;
    const groupError = groupProblem(group);
    if (groupError) found.group = groupError;
    if (!USERNAME.test(cleanTag(tag))) found.telegramTag = 'Тег у форматі @username';
    if (!points) found.points = 'Обери кількість балів';
    const unfinished = unfinishedLine(reason, rolePrompts(roles, group));
    if (!reason.trim()) found.reason = 'Розкажи, за що ти претендуєш на бали';
    else if (unfinished) found.reason = `Заміни ${HINT} на те, що ти робив (${unfinished.slice(0, -1)})`;
    const roleErrors = rolesProblems(roles);
    if (Object.keys(roleErrors).length) found.roles = roleErrors;
    return found;
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const found = check();
    setErrors(found);
    setFailure(null);
    if (Object.keys(found).length) {
      document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
      return;
    }
    setSending(true);
    try {
      await bonusApi.submit({
        fullName: cleanFullName(fullName),
        group: parseKpiGroup(group).normalized,
        telegramTag: `@${cleanTag(tag)}`,
        points,
        reason,
        files,
        roles: rolesPayload(roles, group),
      });
      setSent(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setFailure(err instanceof Error ? err.message : 'Не вдалося надіслати, спробуй ще раз');
    } finally {
      setSending(false);
    }
  };

  if (sent) {
    return (
      <section className="flex flex-col items-center gap-5 rounded-[1.75rem] border border-brand-green/40 bg-surface p-6 text-center sm:p-10">
        <span aria-hidden className="flex size-14 items-center justify-center rounded-2xl bg-brand-green text-3xl font-black text-black">
          ✓
        </span>
        <div>
          <h2 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Заявку надіслано</h2>
          <p className="mt-2 text-muted">Президія перегляне її та внесе бали до списку для деканату.</p>
        </div>
        <dl className="grid w-full max-w-md grid-cols-[auto_1fr] gap-x-5 gap-y-2 rounded-2xl border border-border bg-bg-soft p-4 text-left text-sm">
          <dt className="text-subtle">ПІБ</dt>
          <dd className="font-semibold">{cleanFullName(fullName)}</dd>
          <dt className="text-subtle">Група</dt>
          <dd className="font-semibold">{parseKpiGroup(group).normalized}</dd>
          {roleLabels(rolesPayload(roles, group)).length > 0 && (
            <>
              <dt className="text-subtle">Ролі</dt>
              <dd className="font-semibold">{roleLabels(rolesPayload(roles, group)).join(' · ')}</dd>
            </>
          )}
          <dt className="text-subtle">Бали</dt>
          <dd className="font-semibold">{pointsText(points)}</dd>
          {files.length > 0 && (
            <>
              <dt className="text-subtle">Файли</dt>
              <dd className="font-semibold">{files.length}</dd>
            </>
          )}
        </dl>
      </section>
    );
  }

  return (
    <form
      onSubmit={submit}
      noValidate
      className="flex flex-col gap-8 rounded-[1.75rem] border border-border bg-surface/60 p-5 sm:p-8"
    >
      <fieldset className="flex flex-col gap-5">
        <legend className="mb-5 text-xl font-extrabold tracking-tight sm:text-2xl">Про тебе</legend>
        <Input
          label="ПІБ"
          placeholder="Шевченко Тарас Григорович"
          autoComplete="name"
          value={fullName}
          onChange={(e) => {
            setFullName(e.target.value);
            clear('fullName');
          }}
          onBlur={() => {
            if (!fullName.trim()) return;
            setFullName(cleanFullName(fullName));
            const problem = fullNameProblem(fullName);
            if (problem) setErrors((found) => ({ ...found, fullName: problem }));
          }}
          error={errors.fullName}
          maxLength={150}
        />
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <Input
            label="Шифр групи"
            placeholder="ІП-31"
            value={group}
            onChange={(e) => {
              const next = e.target.value;
              setReason((text) => syncPrompts(text, rolePrompts(roles, group), rolePrompts(roles, next)));
              setGroup(next);
              clear('group');
            }}
            onBlur={() => {
              if (!group.trim()) return;
              const parsed = parseKpiGroup(group);
              if (parsed.valid) setGroup(parsed.normalized);
              const problem = groupProblem(group);
              if (problem) setErrors((found) => ({ ...found, group: problem }));
            }}
            error={errors.group}
            maxLength={20}
          />
          <div className="flex w-full flex-col gap-1.5">
            <label htmlFor="bonus-tag" className="text-sm font-semibold text-muted">
              Тег у Telegram
            </label>
            <div
              className={cn(
                'flex items-center rounded-xl border bg-surface px-4 transition-colors focus-within:border-brand-cyan',
                errors.telegramTag ? 'border-brand-red' : 'border-border',
              )}
            >
              <span aria-hidden className="pr-1 font-bold text-subtle">
                @
              </span>
              <input
                id="bonus-tag"
                placeholder="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={tag}
                onChange={(e) => {
                  setTag(cleanTag(e.target.value));
                  clear('telegramTag');
                }}
                aria-invalid={errors.telegramTag ? true : undefined}
                maxLength={50}
                className="w-full bg-transparent py-3 text-fg outline-none placeholder:text-subtle"
              />
            </div>
            {errors.telegramTag && <span className="text-xs font-medium text-brand-red">{errors.telegramTag}</span>}
          </div>
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 text-xl font-extrabold tracking-tight sm:text-2xl">Твоя роль</legend>
        <p className="text-sm text-muted">Познач усе, що про тебе.</p>
        <RolesField
          value={roles}
          ownGroup={group}
          errors={errors.roles ?? {}}
          onChange={(next) => {
            setReason((text) => syncPrompts(text, rolePrompts(roles, group), rolePrompts(next, group)));
            setRoles(next);
            if (errors.roles) setErrors((found) => ({ ...found, roles: undefined }));
          }}
        />
        <p className="text-sm text-muted">
          Нічого з цього, але допомагав Студраді? Коротко опиши це в обґрунтуванні нижче.
        </p>
      </fieldset>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 text-xl font-extrabold tracking-tight sm:text-2xl">
          На скільки балів претендуєш?
        </legend>
        <div className="grid grid-cols-5 gap-2 sm:grid-cols-10" aria-invalid={errors.points ? true : undefined}>
          {POINTS.map((n) => (
            <label key={n} className="relative">
              <input
                type="radio"
                name="points"
                value={n}
                checked={points === n}
                onChange={() => {
                  setPoints(n);
                  clear('points');
                }}
                className="peer sr-only"
              />
              <span
                className={cn(
                  'flex h-12 cursor-pointer select-none items-center justify-center rounded-xl border text-lg font-extrabold tabular-nums transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-brand-cyan',
                  points === n
                    ? 'border-brand-green bg-brand-green text-black'
                    : 'border-border bg-surface text-muted hover:border-brand-green/60 hover:text-fg',
                  errors.points && !points && 'border-brand-red/60',
                )}
              >
                {n}
              </span>
            </label>
          ))}
        </div>
        {errors.points && <span className="text-xs font-medium text-brand-red">{errors.points}</span>}
      </fieldset>

      <fieldset className="flex flex-col gap-5">
        <legend className="mb-5 text-xl font-extrabold tracking-tight sm:text-2xl">Обґрунтування</legend>
        <Textarea
          aria-label="Обґрунтування"
          placeholder="Де і що ти робив: заходи, проєкти, волонтерство, твоя роль"
          value={reason}
          onChange={(e) => {
            setReason(e.target.value);
            clear('reason');
          }}
          error={errors.reason}
          maxLength={MAX_REASON}
          rows={6}
          hint={
            <p className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm">
              <span className="text-muted">
                Опиши свою участь детально й по суті: від обґрунтування залежить, скільки балів ти отримаєш.
              </span>
              {reason.length > MAX_REASON * 0.8 && (
                <span className="text-xs text-subtle">
                  {reason.length} / {MAX_REASON}
                </span>
              )}
            </p>
          }
        />
        <div className="flex flex-col gap-3">
          <p className="text-sm text-subtle">
            Якщо маєш файли-підтвердження, додай їх сюди: сертифікати чи інші документи.
          </p>
          <FileAnswerField
            question={FILE_QUESTION}
            label="Файли-підтвердження · необовʼязково"
            files={files}
            onChange={(update) => setFiles(update)}
            onBusyChange={setUploading}
          />
        </div>
      </fieldset>

      <div className="flex flex-col gap-3">
        {failure && (
          <p role="alert" className="rounded-xl border border-brand-red/40 bg-brand-red/10 px-4 py-3 text-center text-sm font-semibold text-brand-red">
            {failure}
          </p>
        )}
        <button
          type="submit"
          disabled={sending || uploading}
          className="flex h-14 items-center justify-center rounded-full bg-brand-green px-8 text-base font-extrabold text-black transition hover:bg-[#5cffad] active:scale-[0.98] disabled:opacity-50 sm:self-center"
        >
          {uploading ? 'Завантажуємо файли…' : sending ? 'Надсилаємо…' : 'Надіслати заявку'}
        </button>
      </div>
    </form>
  );
}
