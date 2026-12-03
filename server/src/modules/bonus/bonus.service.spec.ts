import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { BonusApplication } from '@prisma/client';
import type { BotService } from '../../bot/bot.service';
import type { PrismaService } from '../../database/prisma.service';
import * as ExcelJS from 'exceljs';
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
};

function setup(open = true) {
  const rows = new Map<string, BonusApplication>();
  const admins: Admin[] = [];
  let n = 0;
  const prisma = {
    siteSetting: {
      findUnique: () =>
        Promise.resolve(open ? null : { key: 'bonus_open', value: 'false' }),
    },
    departmentMember: {
      findMany: () => Promise.resolve([{ telegramTag: '@boss' }]),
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
        return Promise.resolve(row);
      },
      findMany: () => Promise.resolve([...rows.values()]),
      findUnique: ({ where }: { where: { id: string } }) =>
        Promise.resolve(rows.get(where.id) ?? null),
      update: ({
        where,
        data,
      }: {
        where: { id: string };
        data: Partial<BonusApplication>;
      }) => {
        const row = { ...rows.get(where.id)!, ...data };
        rows.set(where.id, row);
        return Promise.resolve(row);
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
        deputy: 'іп31',
        council: ['Мерч', 'Інше'],
        councilOther: ' Спорт ',
      },
    });
    expect(rows.get(id)?.roles).toEqual({
      deputy: 'ІП-31',
      council: ['Мерч', 'Інше'],
      councilOther: 'Спорт',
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

  it('exports applications with their files as links', async () => {
    const { service } = setup();
    await service.submit(form);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(
      (await service.exportXlsx(boss)) as unknown as ArrayBuffer,
    );
    const sheet = workbook.getWorksheet('Заявки')!;
    expect(sheet.getRow(1).getCell(7).text).toBe('Обґрунтування');
    expect(sheet.getRow(2).getCell(2).text).toBe('Шевченко Тарас Григорович');
    expect(sheet.getRow(2).getCell(8).text).toBe(
      `сертифікат.pdf: https://fice-sc.kpi.ua${FILE}`,
    );
  });

  it('refuses to delete a student application', async () => {
    const { service } = setup();
    const { id } = await service.submit(form);
    await expect(service.remove(boss, id)).rejects.toThrow(BadRequestException);
  });
});
