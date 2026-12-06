import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { BonusApplication } from '@prisma/client';
import type { BotService } from '../../bot/bot.service';
import type { PrismaService } from '../../database/prisma.service';
import { BonusService } from './bonus.service';

jest.mock('fs', () => ({
  ...jest.requireActual<typeof import('fs')>('fs'),
  existsSync: jest.fn(() => true),
}));

const FILE = '/uploads/0e352379-dbd8-407f-98a5-38d60ab53528.pdf';
const boss = { telegramId: 1n, username: 'Boss', staffName: 'Boss' };
const stranger = { telegramId: 2n, username: 'someone', staffName: 'x' };

type Admin = {
  telegramTag: string;
  telegramId: bigint | null;
  addedBy: string;
  departmentSlug?: string | null;
};
type Score = {
  applicationId: string;
  part: string;
  points: number;
  setBy: string;
};

function setup(open = true) {
  const rows = new Map<string, BonusApplication>();
  const admins: Admin[] = [];
  const scores: Score[] = [];
  let n = 0;
  const withScores = (row?: BonusApplication) =>
    row && { ...row, scores: scores.filter((x) => x.applicationId === row.id) };
  const prisma = {
    siteSetting: {
      findUnique: () =>
        Promise.resolve(open ? null : { key: 'bonus_open', value: 'false' }),
    },
    departmentMember: {
      findMany: () => Promise.resolve([{ telegramTag: '@boss' }]),
    },
    department: {
      findMany: () =>
        Promise.resolve([
          { slug: 'media', head: { telegramTag: '@media_head' } },
        ]),
    },
    bonusScore: {
      findMany: ({ where }: { where: { applicationId: string } }) =>
        Promise.resolve(
          scores.filter((x) => x.applicationId === where.applicationId),
        ),
      deleteMany: ({
        where,
      }: {
        where: { applicationId: string; part: string };
      }) => {
        const at = scores.findIndex(
          (x) =>
            x.applicationId === where.applicationId && x.part === where.part,
        );
        if (at >= 0) scores.splice(at, 1);
        return Promise.resolve({ count: at >= 0 ? 1 : 0 });
      },
      upsert: ({ create }: { create: Score }) => {
        const found = scores.find(
          (x) =>
            x.applicationId === create.applicationId && x.part === create.part,
        );
        if (found)
          Object.assign(found, { points: create.points, setBy: create.setBy });
        else scores.push({ ...create });
        return Promise.resolve(create);
      },
    },
    bonusAdmin: {
      findFirst: ({ where }: { where: { OR: Partial<Admin>[] } }) =>
        Promise.resolve(
          admins.find((row) =>
            where.OR.some((cond) =>
              Object.entries(cond).every(
                ([k, v]) => row[k as keyof Admin] === v,
              ),
            ),
          ) ?? null,
        ),
      findUnique: ({ where }: { where: { telegramTag: string } }) =>
        Promise.resolve(
          admins.find((a) => a.telegramTag === where.telegramTag) ?? null,
        ),
      findMany: () => Promise.resolve(admins),
      create: ({ data }: { data: Omit<Admin, 'telegramId'> }) => {
        admins.push({ ...data, telegramId: null });
        return Promise.resolve(data);
      },
      update: ({
        where,
        data,
      }: {
        where: { telegramTag: string };
        data: Partial<Admin>;
      }) => {
        const row = admins.find((a) => a.telegramTag === where.telegramTag)!;
        Object.assign(row, data);
        return Promise.resolve(row);
      },
    },
    bonusApplication: {
      create: ({ data }: { data: Partial<BonusApplication> }) => {
        const row = {
          id: `id-${++n}`,
          telegramTag: null,
          requested: null,
          files: [],
          roles: {},
          status: 'NEW',
          points: null,
          note: null,
          deanStatus: 'PENDING',
          addedBy: null,
          reviewedBy: null,
          createdAt: new Date(),
          ...data,
        } as BonusApplication;
        rows.set(row.id, row);
        return Promise.resolve(withScores(row));
      },
      findMany: () => Promise.resolve([...rows.values()].map(withScores)),
      findUnique: ({ where }: { where: { id: string } }) =>
        Promise.resolve(withScores(rows.get(where.id)) ?? null),
      update: ({
        where,
        data,
      }: {
        where: { id: string };
        data: Partial<BonusApplication>;
      }) => {
        const row = { ...rows.get(where.id)!, ...data };
        rows.set(where.id, row);
        return Promise.resolve(withScores(row));
      },
    },
  };
  const config = { get: () => undefined }; // no ADMIN_GROUP_CHAT_ID: the tag is enough
  const service = new BonusService(
    prisma as unknown as PrismaService,
    config as unknown as ConfigService,
    {} as BotService,
  );
  return { service, rows, admins };
}

const form = {
  fullName: '  Шевченко   Тарас Григорович ',
  group: 'іп 31',
  telegramTag: 'https://t.me/Taras_S',
  points: 5,
  reason: 'Організовував захід',
  files: [{ url: FILE, name: 'сертифікат.pdf' }],
};

describe('BonusService', () => {
  it('cleans up a submitted form', async () => {
    const { service, rows } = setup();
    const { id } = await service.submit(form);
    expect(rows.get(id)).toMatchObject({
      fullName: 'Шевченко Тарас Григорович',
      group: 'ІП-31',
      telegramTag: '@taras_s',
      requested: 5,
      files: [{ url: FILE, name: 'сертифікат.pdf' }],
    });
  });

  it('tidies a full name the way the dean office lists it', async () => {
    const { service, rows } = setup();
    for (const [typed, saved] of [
      ['шевченко ТАРАС григорович', 'Шевченко Тарас Григорович'],
      ['Марiя Коваль-Петренко', 'Марія Коваль-Петренко'], // Latin i
      ["мар'яна квітка-основʼяненко", "Мар'яна Квітка-Основʼяненко"],
      ['МакКензі Олена', 'МакКензі Олена'],
      ['КОВАЛЬ-петренко МАРiЯ', 'Коваль-Петренко Марія'],
    ]) {
      const { id } = await service.submit({ ...form, fullName: typed });
      expect(rows.get(id)?.fullName).toBe(saved);
    }
  });

  it('takes only FICE groups', async () => {
    const { service, rows } = setup();
    for (const group of [
      'ІТ-в61ф',
      'ІА-зп61',
      'ІВ-61мн',
      'іо-з61мп',
      'IП 31',
    ]) {
      const { id } = await service.submit({ ...form, group });
      expect(rows.get(id)?.group).toMatch(/^І[АВІКМОПСТ]-/);
    }
    for (const group of ['ІЯ-31', 'ІН-41', 'КВ-31', 'ІП-3', 'ІП-31х', 'ІП']) {
      await expect(service.submit({ ...form, group })).rejects.toThrow(
        BadRequestException,
      );
    }
  });

  it('keeps the roles checked in the form', async () => {
    const { service, rows } = setup();
    const { id } = await service.submit({
      ...form,
      roles: {
        curator: 'io-44; іі53, ІО-44',
        deputy: 'іп31',
        council: ['Мерч', 'Медіа'],
      },
    });
    expect(rows.get(id)?.roles).toEqual({
      curator: 'ІО-44, ІІ-53',
      deputy: 'ІП-31',
      council: ['Мерч', 'Медіа'],
    });
    for (const roles of [
      { starosta: 'ІП-31', deputy: 'ІП-31' },
      { curator: 'КВ-31' },
      { council: [] },
      { council: ['Інше'] },
    ]) {
      await expect(service.submit({ ...form, roles })).rejects.toThrow(
        BadRequestException,
      );
    }
  });

  it('lets the presidium fix a new application only', async () => {
    const { service } = setup();
    const { id } = await service.submit(form);
    const fixed = await service.update(boss, id, {
      reason: 'Організатор Днів ФІОТ',
      requested: 3,
    });
    expect(fixed).toMatchObject({
      reason: 'Організатор Днів ФІОТ',
      requested: 3,
    });
    await service.update(boss, id, { status: 'APPROVED' });
    await expect(service.update(boss, id, { reason: 'інше' })).rejects.toThrow(
      BadRequestException,
    );
  });

  it('refuses bad forms and a closed form', async () => {
    const { service } = setup();
    for (const bad of [
      { group: 'КВ-31' },
      { fullName: 'Тарас' },
      { fullName: 'Шевченко Т. Г.' },
      { fullName: 'Shevchenko Taras' },
      { fullName: 'Шевченко Тарас 2' },
      { fullName: 'Шевченко Тарас Григорович Іванович Петрович' },
      { fullName: 'Шевченко Эдуард' },
      { telegramTag: '@x' },
      { files: [{ url: '/uploads/evil.html' }] },
      { files: [{ url: FILE }, { url: FILE }] },
    ]) {
      await expect(service.submit({ ...form, ...bad })).rejects.toThrow(
        BadRequestException,
      );
    }
    await expect(setup(false).service.submit(form)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('lets only the presidium in', async () => {
    const { service } = setup();
    await expect(service.adminView(stranger)).rejects.toThrow(
      ForbiddenException,
    );
    await expect(service.adminView(boss)).resolves.toMatchObject({
      me: '@boss',
      isPresidium: true,
    });
  });

  it('lets in whom the presidium adds, bound to their account', async () => {
    const { service, rows, admins } = setup();
    await service.addAdmin(boss, 'https://t.me/SomeOne');
    expect(admins).toMatchObject([
      { telegramTag: '@someone', telegramId: null },
    ]);

    const view = await service.adminView(stranger);
    expect(view).toMatchObject({
      me: '@someone',
      isPresidium: false,
      admins: [],
    });
    expect(admins[0].telegramId).toBe(2n);
    const { id } = await service.submit(form);
    await service.update(stranger, id, { status: 'APPROVED' });
    expect(rows.get(id)?.reviewedBy).toBe('@someone');

    // Only the presidium manages the list; the tag alone no longer lets in another account.
    await expect(service.addAdmin(stranger, '@other')).rejects.toThrow(
      ForbiddenException,
    );
    const thief = { telegramId: 3n, username: 'someone', staffName: 'x' };
    await expect(service.adminView(thief)).rejects.toThrow(ForbiddenException);
  });

  it('approves with the asked points and locks what the dean office has', async () => {
    const { service } = setup();
    const { id } = await service.submit(form);
    await expect(
      service.update(boss, id, { deanStatus: 'ENTERED' }),
    ).rejects.toThrow(BadRequestException);

    const approved = await service.update(boss, id, { status: 'APPROVED' });
    expect(approved).toMatchObject({ points: 5, reviewedBy: '@boss' });

    await service.update(boss, id, { deanStatus: 'ENTERED' });
    await expect(service.update(boss, id, { points: 3 })).rejects.toThrow(
      ConflictException,
    );
    await expect(
      service.update(boss, id, { status: 'REJECTED' }),
    ).rejects.toThrow(ConflictException);
    // Notes and the mark itself stay editable; unmarking unlocks.
    await service.update(boss, id, { note: 'ок' });
    const changed = await service.update(boss, id, {
      deanStatus: 'PENDING',
      points: 3,
    });
    expect(changed).toMatchObject({ points: 3, deanStatus: 'PENDING' });

    const rejected = await service.update(boss, id, { status: 'REJECTED' });
    expect(rejected).toMatchObject({ points: null, deanStatus: 'PENDING' });
  });

  it('adds up the parts, at most 20, and follows them once approved', async () => {
    const { service, rows } = setup();
    const { id } = await service.submit({
      ...form,
      roles: { starosta: 'ІП-31', curator: 'ІП-51', council: ['Медіа'] },
    });
    await expect(service.setScore(boss, id, 'starosta', 8)).rejects.toThrow(
      BadRequestException,
    ); // starosta: up to 7
    await expect(service.setScore(boss, id, 'deputy', 1)).rejects.toThrow(
      BadRequestException,
    ); // not a deputy
    await service.setScore(boss, id, 'starosta', 7);
    await service.setScore(boss, id, 'curator', 10);
    await service.update(boss, id, { status: 'APPROVED', points: 3 });
    expect(rows.get(id)?.points).toBe(17); // the sum, not the 3

    await service.setScore(boss, id, 'dept:media', 9);
    expect(rows.get(id)?.points).toBe(20); // 26, capped
    await service.update(boss, id, { deanStatus: 'ENTERED' });
    await expect(service.setScore(boss, id, 'curator', 5)).rejects.toThrow(
      ConflictException,
    );
  });

  it("lets a department head score only their department's members", async () => {
    const { service, admins } = setup();
    const head = { telegramId: 7n, username: 'media_head', staffName: 'H' };
    const media = await service.submit({
      ...form,
      reason:
        'Староста групи ІП-31\nЧлен департаменту «Медіа»\nЧлен департаменту «Мерч»\nЗнімав відео',
      roles: { starosta: 'ІП-31', council: ['Медіа', 'Мерч'] },
    });
    const merch = await service.submit({
      ...form,
      roles: { council: ['Мерч'] },
    });
    await service.update(boss, media.id, { note: 'для президії' });

    const view = await service.adminView(head);
    expect(view).toMatchObject({ isAdmin: false, departments: ['media'] });
    expect(view.items.map((i) => i.id)).toEqual([media.id]);
    expect(view.items[0]).toMatchObject({
      note: null,
      requested: null,
      roles: { council: ['Медіа'] }, // not the starosta, not Мерч
      reason: 'Член департаменту «Медіа»\nЗнімав відео',
    });

    await service.setScore(head, media.id, 'dept:media', 6);
    await expect(service.setScore(head, media.id, 'other', 2)).rejects.toThrow(
      ForbiddenException,
    );
    await expect(
      service.setScore(head, merch.id, 'dept:merch', 2),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      service.update(head, media.id, { status: 'APPROVED' }),
    ).rejects.toThrow(ForbiddenException);

    // A deputy head the presidium adds for one department.
    await service.addAdmin(boss, '@merch_deputy', 'merch');
    expect(admins[0]).toMatchObject({ departmentSlug: 'merch' });
    const deputy = { telegramId: 8n, username: 'merch_deputy', staffName: 'D' };
    await service.setScore(deputy, merch.id, 'dept:merch', 3);
    await expect(service.adminView(deputy)).resolves.toMatchObject({
      isAdmin: false,
      departments: ['merch'],
    });
  });

  it('lets a head redirect a mixed-up department, not into one it has', async () => {
    const { service, rows } = setup();
    const head = { telegramId: 7n, username: 'media_head', staffName: 'H' };
    const { id } = await service.submit({
      ...form,
      reason: 'Член департаменту «Медіа»\nЧлен департаменту «Мерч»\nМонтаж',
      roles: { council: ['Медіа', 'Мерч'] },
    });
    await service.setScore(head, id, 'dept:media', 4);
    const view = await service.adminView(head);
    expect(view.items[0]).toMatchObject({
      moveTo: ['projects', 'education', 'partnerships', 'applicants'],
    });

    await expect(
      service.moveDepartment(head, id, 'media', 'merch'),
    ).rejects.toThrow(BadRequestException); // already in Мерч
    await expect(
      service.moveDepartment(head, id, 'merch', 'projects'),
    ).rejects.toThrow(ForbiddenException); // not their department

    await service.moveDepartment(head, id, 'media', 'projects');
    const moved = rows.get(id)!;
    expect(moved.roles).toEqual({ council: ['Проєктний', 'Мерч'] });
    expect(moved.reason).toBe(
      'Член департаменту «Проєктний»\nЧлен департаменту «Мерч»\nМонтаж',
    );
    const { scores } = await service
      .adminView(boss)
      .then((v) => v.items.find((i) => i.id === id)!);
    expect(scores).toEqual([]); // the media head's 4 went with it
    expect((await service.adminView(head)).items).toEqual([]);
  });

  it('cuts a sum over what is due with negative other help', async () => {
    const { service, rows } = setup();
    const { id } = await service.submit({
      ...form,
      roles: { council: ['Медіа', 'Мерч'] },
    });
    await service.setScore(boss, id, 'dept:media', 15);
    await service.setScore(boss, id, 'dept:merch', 15);
    await service.setScore(boss, id, 'other', -15);
    await expect(service.setScore(boss, id, 'dept:media', -1)).rejects.toThrow(
      BadRequestException,
    );
    await service.update(boss, id, { status: 'APPROVED' });
    expect(rows.get(id)?.points).toBe(15); // 30 - 15
    await service.setScore(boss, id, 'other', -20);
    expect(rows.get(id)?.points).toBe(10);
  });

  it('refuses to delete a student application', async () => {
    const { service } = setup();
    const { id } = await service.submit(form);
    await expect(service.remove(boss, id)).rejects.toThrow(BadRequestException);
  });
});
