import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BonusApplication, Prisma } from '@prisma/client';
import { inAdminGroup } from '../../auth/admin-group';
import {
  isFiceGroup,
  LATIN_TO_CYRILLIC,
  parseKpiGroup,
} from '../../common/kpi-groups';
import type { ResolvedTelegramUser } from '../../auth/init-data.util';
import { BotService } from '../../bot/bot.service';
import { PrismaService } from '../../database/prisma.service';
import { ownUploadExists, ownUploadUrl } from '../../upload/own-upload';
import { extensionsOf } from '../../upload/upload-types';
import { telegramTagOf } from '../event/registration-identity';
import { PRESIDIUM_ROLES, tagUsername } from '../interview/interview-rules';
import { oneLine } from '../shari/shari-rules';
import {
  AddBonusDto,
  BonusFileDto,
  BonusRolesDto,
  COUNCIL_DEPARTMENTS,
  DeanStatusDto,
  SubmitBonusDto,
  UpdateBonusDto,
} from './bonus.dto';
import {
  BonusRoles,
  DEPARTMENT_SLUG,
  departmentNameOf,
  forHead,
  movedReason,
  partsOf,
  totalOf,
} from './bonus-table';

type User = ResolvedTelegramUser;

const OPEN_KEY = 'bonus_open';
const FILE_URL = ownUploadUrl(extensionsOf(['IMAGE', 'PDF', 'WORD']));
const WITH_SCORES = { scores: true } as const;
const LOCKED =
  'Ці бали вже внесено в базу деканату. Спершу зніми позначку «Внесено».';

/** A Ukrainian name word; parts joined by an apostrophe or a hyphen (Мар'яна, Квітка-Основʼяненко). */
const UA_WORD = /^[А-ЩЬЮЯҐЄІЇа-щьюяґєії]+(?:['’ʼ`-][А-ЩЬЮЯҐЄІЇа-щьюяґєії]+)*$/;

/** "Марія", "МакКензі": a part that already looks like a name keeps its letters. */
const capitalize = (part: string) =>
  /^\p{Lu}\p{Ll}/u.test(part)
    ? part
    : part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();

/**
 * The full name as the dean's office lists it: Latin look-alike letters made
 * Cyrillic, шевченко / ШЕВЧЕНКО → Шевченко (each part of a hyphenated name).
 */
function fullNameOf(raw: string): string {
  const words = oneLine(raw)
    .split(' ')
    .filter(Boolean)
    .map((word) =>
      [...word]
        .map((ch) => LATIN_TO_CYRILLIC[ch] ?? ch)
        .join('')
        .split('-')
        .map(capitalize)
        .join('-'),
    );
  if (words.length < 2) {
    throw new BadRequestException('Вкажи прізвище, імʼя та по батькові');
  }
  if (words.length > 4 || !words.every((word) => UA_WORD.test(word))) {
    throw new BadRequestException(
      'Напиши ПІБ повністю українськими літерами, без скорочень і цифр',
    );
  }
  return words.join(' ');
}

function groupOf(raw: string): string {
  const parsed = parseKpiGroup(raw);
  if (!parsed.valid) {
    throw new BadRequestException('Вкажи шифр групи у форматі ІП-31');
  }
  if (!isFiceGroup(parsed)) {
    throw new BadRequestException(
      `Приймаємо лише групи ФІОТ, а ${parsed.normalized} — не з ФІОТ`,
    );
  }
  return parsed.normalized;
}

/** The roles checked in the form, their groups checked like the student's own. */
function rolesOf(dto: BonusRolesDto = {}): BonusRoles {
  const roles: BonusRoles = {};
  if (dto.starosta && dto.deputy) {
    throw new BadRequestException(
      'Староста і заступник старости не можуть бути обрані одночасно',
    );
  }
  for (const role of ['starosta', 'deputy'] as const) {
    if (dto[role] !== undefined) roles[role] = groupOf(dto[role]);
  }
  if (dto.curator !== undefined) {
    // A curator may have several groups: "ІО-44, ІІ-53".
    const groups = dto.curator
      .split(/[,;]+/)
      .map((part) => part.trim())
      .filter(Boolean);
    if (!groups.length) {
      throw new BadRequestException('Вкажи групу, яку куруєш');
    }
    roles.curator = [...new Set(groups.map(groupOf))].join(', ');
  }
  if (dto.council !== undefined) {
    const council = [...new Set(dto.council)];
    if (!council.length) {
      throw new BadRequestException('Обери свій департамент у Студраді');
    }
    if (council.some((name) => !COUNCIL_DEPARTMENTS.includes(name))) {
      throw new BadRequestException('Такого департаменту немає');
    }
    roles.council = council;
  }
  return roles;
}

function tagOf(raw: string): string {
  const username = tagUsername(raw);
  if (!username) {
    throw new BadRequestException('Вкажи тег у Telegram у форматі @username');
  }
  return telegramTagOf(username);
}

function filesOf(files: BonusFileDto[]): { url: string; name: string }[] {
  const seen = new Set<string>();
  return files.map((file, i) => {
    const url = file.url.trim();
    if (!FILE_URL.test(url)) {
      throw new BadRequestException('Можна додати фото, PDF або Word');
    }
    if (seen.has(url)) {
      throw new BadRequestException('Один файл додано двічі');
    }
    if (!ownUploadExists(url, FILE_URL)) {
      throw new BadRequestException('Файл не знайдено, додай його ще раз');
    }
    seen.add(url);
    return { url, name: oneLine(file.name) || `Файл ${i + 1}` };
  });
}

/**
 * Додаткові бали. Students apply through the public form; the presidium
 * (signed in with the Telegram Login Widget, like on /shari) reviews them and
 * keeps the list for the dean's office.
 */
@Injectable()
export class BonusService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly bot: BotService,
  ) {}

  async isOpen(): Promise<boolean> {
    const row = await this.prisma.siteSetting.findUnique({
      where: { key: OPEN_KEY },
    });
    return row?.value !== 'false';
  }

  async submit(dto: SubmitBonusDto) {
    if (!(await this.isOpen())) {
      throw new ForbiddenException('Прийом заявок закрито');
    }
    const row = await this.prisma.bonusApplication.create({
      data: {
        fullName: fullNameOf(dto.fullName),
        group: groupOf(dto.group),
        telegramTag: tagOf(dto.telegramTag),
        requested: dto.points,
        reason: dto.reason.trim(),
        files: filesOf(dto.files ?? []),
        roles: rolesOf(dto.roles) as Prisma.InputJsonObject,
      },
      select: { id: true },
    });
    return row;
  }

  // ---- Presidium -----------------------------------------------------------

  /**
   * Presidium = a presidium tag plus membership in the admin group (see
   * admin-group.ts). Admin = presidium or someone the presidium let in on the
   * Доступ tab, bound to the account on first sign-in (as on /shari). A head
   * (by the tag in the site admin) or someone added for one department only
   * scores that department. `me` is the tag decisions are signed with.
   */
  private async access(user: User) {
    const username = tagUsername(user.username);
    const [presidium, added, heads] = await Promise.all([
      username
        ? this.prisma.departmentMember.findMany({
            where: {
              role: { in: PRESIDIUM_ROLES },
              telegramTag: { not: null },
            },
            select: { telegramTag: true },
          })
        : ([] as { telegramTag: string | null }[]),
      this.prisma.bonusAdmin.findFirst({
        where: {
          OR: [
            { telegramId: user.telegramId },
            ...(username
              ? [{ telegramId: null, telegramTag: telegramTagOf(username) }]
              : []),
          ],
        },
      }),
      username
        ? this.prisma.department.findMany({
            where: {
              slug: { not: null },
              head: { telegramTag: { not: null } },
            },
            select: { slug: true, head: { select: { telegramTag: true } } },
          })
        : ([] as {
            slug: string | null;
            head: { telegramTag: string | null } | null;
          }[]),
    ]);
    if (added && added.telegramId === null) {
      await this.prisma.bonusAdmin.update({
        where: { telegramTag: added.telegramTag },
        data: { telegramId: user.telegramId },
      });
    }
    const isPresidium =
      presidium.some((m) => tagUsername(m.telegramTag) === username) &&
      (await inAdminGroup(this.config, this.bot, user.telegramId));
    const headOf = heads
      .filter((d) => tagUsername(d.head?.telegramTag) === username)
      .map((d) => d.slug!);
    return {
      isPresidium,
      isAdmin: isPresidium || (!!added && !added.departmentSlug),
      departments: [
        ...new Set([
          ...headOf,
          ...(added?.departmentSlug ? [added.departmentSlug] : []),
        ]),
      ],
      me: username ? telegramTagOf(username) : (added?.telegramTag ?? ''),
    };
  }

  /** The presidium and the people it let in. Returns the tag to sign with. */
  private async requireAdmin(user: User): Promise<string> {
    const { isAdmin, me } = await this.access(user);
    if (!isAdmin) {
      throw new ForbiddenException(
        'Це доступно лише президії та тим, кому вона дала доступ',
      );
    }
    return me;
  }

  private async requirePresidium(user: User) {
    if (!(await this.access(user)).isPresidium) {
      throw new ForbiddenException('Це доступно лише президії');
    }
  }

  private async row(id: string) {
    const row = await this.prisma.bonusApplication.findUnique({
      where: { id },
      include: WITH_SCORES,
    });
    if (!row) throw new NotFoundException('Такої заявки немає');
    return row;
  }

  async adminView(user: User) {
    const { isAdmin, isPresidium, departments, me } = await this.access(user);
    if (!isAdmin && !departments.length) {
      throw new ForbiddenException(
        'Це доступно лише президії та тим, кому вона дала доступ',
      );
    }
    if (!isAdmin) return this.departmentView(me, departments);
    const [open, items, admins] = await Promise.all([
      this.isOpen(),
      this.prisma.bonusApplication.findMany({
        orderBy: { createdAt: 'asc' },
        include: WITH_SCORES,
      }),
      // Only the presidium manages who else gets in.
      isPresidium ? this.adminList() : [],
    ]);
    const sheet = this.config
      .get<string>('GOOGLE_BONUS_SPREADSHEET_ID')
      ?.trim();
    return {
      me,
      isAdmin: true,
      isPresidium,
      departments,
      admins,
      open,
      items,
      sheetUrl: sheet
        ? `https://docs.google.com/spreadsheets/d/${sheet}/edit`
        : null,
    };
  }

  /**
   * What a department head scores: applications that ticked their
   * departments and are not rejected, without the presidium's notes.
   */
  private async departmentView(me: string, departments: string[]) {
    const rows = await this.prisma.bonusApplication.findMany({
      where: { addedBy: null, status: { not: 'REJECTED' } },
      orderBy: { createdAt: 'asc' },
      include: WITH_SCORES,
    });
    const mine = (r: BonusApplication) =>
      ((r.roles as BonusRoles).council ?? []).some((name) =>
        departments.includes(DEPARTMENT_SLUG[name]),
      );
    return {
      me,
      isAdmin: false,
      isPresidium: false,
      departments,
      admins: [],
      open: await this.isOpen(),
      items: rows.filter(mine).map((r) => forHead(r, departments)),
      sheetUrl: null,
    };
  }

  /**
   * Sets one part of an application's points (null clears it). The presidium
   * and full admins score any part, a head only their department's. An
   * approved application's points follow the sum; entered ones are locked.
   */
  async setScore(
    user: User,
    id: string,
    part: string,
    points: number | null | undefined,
  ) {
    const { isAdmin, departments, me } = await this.access(user);
    const row = await this.row(id);
    const target = partsOf(row.roles).find((p) => p.part === part);
    if (!target) {
      throw new BadRequestException('Ця заявка таких балів не має');
    }
    const ownDepartment =
      part.startsWith('dept:') && departments.includes(part.slice(5));
    if (!isAdmin && !ownDepartment) {
      throw new ForbiddenException('Ти оцінюєш лише свій департамент');
    }
    if (row.deanStatus === 'ENTERED') throw new ConflictException(LOCKED);
    // Only "other" goes below zero: it cuts down a sum over what is due
    // (a first-year with 30 points across departments, say).
    if (
      points !== null &&
      points !== undefined &&
      points < 0 &&
      part !== 'other'
    ) {
      throw new BadRequestException(`За «${target.label}» — не менше 0`);
    }
    if (points !== null && points !== undefined && points > target.max) {
      throw new BadRequestException(
        `За «${target.label}» — не більше ${target.max}`,
      );
    }
    const key = { applicationId_part: { applicationId: id, part } };
    if (points === null || points === undefined) {
      await this.prisma.bonusScore.deleteMany({
        where: { applicationId: id, part },
      });
    } else {
      await this.prisma.bonusScore.upsert({
        where: key,
        create: { applicationId: id, part, points, setBy: me },
        update: { points, setBy: me },
      });
    }
    const scores = await this.prisma.bonusScore.findMany({
      where: { applicationId: id },
    });
    if (row.status === 'APPROVED' && scores.length) {
      await this.prisma.bonusApplication.update({
        where: { id },
        data: { points: totalOf(scores) },
      });
    }
    const saved = await this.row(id);
    return isAdmin ? saved : forHead(saved, departments);
  }

  /**
   * Moves an application from a department the applicant mixed up to the one
   * they meant: a head of `from` (or a full admin) can, to a department the
   * application doesn't have yet. The points `from` gave go with it.
   */
  async moveDepartment(user: User, id: string, from: string, to: string) {
    const { isAdmin, departments } = await this.access(user);
    if (!isAdmin && !departments.includes(from)) {
      throw new ForbiddenException(
        'Перенаправити можна лише зі свого департаменту',
      );
    }
    const row = await this.row(id);
    const roles = row.roles as BonusRoles;
    const council = roles.council ?? [];
    const fromName = departmentNameOf(from);
    const toName = departmentNameOf(to);
    if (!fromName || !council.includes(fromName)) {
      throw new BadRequestException('Цієї заявки немає в цьому департаменті');
    }
    if (!toName || council.includes(toName)) {
      throw new BadRequestException('Туди цю заявку перенаправити не можна');
    }
    if (row.deanStatus === 'ENTERED') throw new ConflictException(LOCKED);

    await this.prisma.bonusScore.deleteMany({
      where: { applicationId: id, part: `dept:${from}` },
    });
    const scores = await this.prisma.bonusScore.findMany({
      where: { applicationId: id },
    });
    await this.prisma.bonusApplication.update({
      where: { id },
      data: {
        roles: {
          ...roles,
          council: council.map((name) => (name === fromName ? toName : name)),
        } as Prisma.InputJsonObject,
        reason: movedReason(row.reason, fromName, toName),
        ...(row.status === 'APPROVED' && scores.length
          ? { points: totalOf(scores) }
          : {}),
      },
    });
    const saved = await this.row(id);
    return isAdmin ? saved : { id, movedTo: to };
  }

  private async adminList() {
    const rows = await this.prisma.bonusAdmin.findMany({
      orderBy: { createdAt: 'asc' },
    });
    return rows.map((a) => ({
      telegramTag: a.telegramTag,
      signedIn: a.telegramId !== null,
      addedBy: a.addedBy,
      departmentSlug: a.departmentSlug,
    }));
  }

  /**
   * Lets someone outside the presidium in: with everything but this list, or
   * only to score one department (a deputy head).
   */
  async addAdmin(user: User, rawTag: string, departmentSlug?: string) {
    await this.requirePresidium(user);
    const username = tagUsername(rawTag);
    if (!username) throw new BadRequestException('Вкажи @тег у Telegram');
    const telegramTag = telegramTagOf(username);
    if (await this.prisma.bonusAdmin.findUnique({ where: { telegramTag } })) {
      throw new ConflictException('У цієї людини вже є доступ');
    }
    await this.prisma.bonusAdmin.create({
      data: {
        telegramTag,
        departmentSlug: departmentSlug ?? null,
        addedBy: (user.username ? `@${user.username}` : user.staffName).slice(
          0,
          120,
        ),
      },
    });
    return this.adminList();
  }

  async removeAdmin(user: User, rawTag: string) {
    await this.requirePresidium(user);
    const username = tagUsername(rawTag);
    if (username) {
      await this.prisma.bonusAdmin.deleteMany({
        where: { telegramTag: telegramTagOf(username) },
      });
    }
    return this.adminList();
  }

  async setOpen(user: User, open: boolean) {
    await this.requireAdmin(user);
    await this.prisma.siteSetting.upsert({
      where: { key: OPEN_KEY },
      create: { key: OPEN_KEY, value: String(open) },
      update: { value: String(open) },
    });
    return { open };
  }

  async add(user: User, dto: AddBonusDto) {
    const me = await this.requireAdmin(user);
    return this.prisma.bonusApplication.create({
      data: {
        fullName: fullNameOf(dto.fullName),
        group: groupOf(dto.group),
        telegramTag: dto.telegramTag?.trim() ? tagOf(dto.telegramTag) : null,
        reason: dto.reason?.trim() ?? '',
        status: 'APPROVED',
        points: dto.points,
        addedBy: me,
        reviewedBy: me,
      },
      include: WITH_SCORES,
    });
  }

  /**
   * A decision, a dean's office mark, a note or a corrected name. Points
   * entered into the dean's database are locked until that mark is taken off.
   */
  async update(user: User, id: string, dto: UpdateBonusDto) {
    const me = await this.requireAdmin(user);
    const row = await this.row(id);
    const status = dto.status ?? row.status;
    // Scored by parts: the points are their sum; otherwise as given.
    const points =
      status !== 'APPROVED'
        ? null
        : row.scores.length
          ? totalOf(row.scores) || null
          : (dto.points ?? row.points ?? row.requested);
    const decided = status !== row.status || points !== row.points;

    const entered = (dto.deanStatus ?? row.deanStatus) === 'ENTERED';
    if (row.deanStatus === 'ENTERED' && entered && decided) {
      throw new ConflictException(LOCKED);
    }
    if (status === 'APPROVED' && !points) {
      throw new BadRequestException(
        row.scores.length
          ? 'Постав бали хоча б за одну складову'
          : 'Вкажи, скільки балів підтвердити',
      );
    }
    if (dto.deanStatus && status !== 'APPROVED') {
      throw new BadRequestException(
        'Позначки деканату — лише для підтверджених балів',
      );
    }

    const data: Prisma.BonusApplicationUpdateInput = {};
    if (decided) {
      Object.assign(data, { status, points, reviewedBy: me });
      // Out of the list: nothing of it is left to enter.
      if (status !== 'APPROVED') data.deanStatus = 'PENDING';
    }
    if (dto.deanStatus) data.deanStatus = dto.deanStatus;
    // A student's words and points can be fixed only before the decision;
    // what a row the presidium added is for, any time.
    if (dto.reason !== undefined || dto.requested !== undefined) {
      const fixable = row.addedBy
        ? dto.requested === undefined
        : row.status === 'NEW';
      if (!fixable) {
        throw new BadRequestException(
          'Обґрунтування і бали можна змінити лише в нової заявки',
        );
      }
      if (dto.reason !== undefined) {
        const reason = dto.reason.trim();
        if (!reason && !row.addedBy) {
          throw new BadRequestException('Обґрунтування не може бути порожнім');
        }
        data.reason = reason;
      }
      if (dto.requested !== undefined) data.requested = dto.requested;
    }
    if (dto.note !== undefined) data.note = dto.note.trim() || null;
    if (dto.fullName !== undefined) data.fullName = fullNameOf(dto.fullName);
    if (dto.group !== undefined) data.group = groupOf(dto.group);
    if (dto.telegramTag !== undefined) {
      data.telegramTag = dto.telegramTag.trim() ? tagOf(dto.telegramTag) : null;
    }
    return this.prisma.bonusApplication.update({
      where: { id },
      data,
      include: WITH_SCORES,
    });
  }

  /** Marks many rows of the list at once (a whole group entered, say). */
  async setDeanStatus(user: User, dto: DeanStatusDto) {
    await this.requireAdmin(user);
    const { count } = await this.prisma.bonusApplication.updateMany({
      where: { id: { in: dto.ids }, status: 'APPROVED' },
      data: { deanStatus: dto.deanStatus },
    });
    return { count };
  }

  /** Only rows the presidium added; a student's application is rejected instead. */
  async remove(user: User, id: string) {
    await this.requireAdmin(user);
    const row = await this.row(id);
    if (!row.addedBy) {
      throw new BadRequestException(
        'Заявку студента не видаляють — відхили її',
      );
    }
    if (row.deanStatus === 'ENTERED') throw new ConflictException(LOCKED);
    await this.prisma.bonusApplication.delete({ where: { id } });
    return { id };
  }
}
