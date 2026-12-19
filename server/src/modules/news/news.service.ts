import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { paginated, skipFor } from '../../common/pagination';
import { CreateNewsDto } from './dto/create-news.dto';
import { NewsQueryDto, NewsStatsQueryDto } from './dto/news-query.dto';
import { kyivDaysFilter } from '../event/event-timing';
import { UpdateNewsDto } from './dto/update-news.dto';

@Injectable()
export class NewsService {
  constructor(private readonly prisma: PrismaService) {}

  create(dto: CreateNewsDto) {
    return this.prisma.news.create({ data: dto });
  }

  async findAll({
    page,
    limit,
    search,
    category,
    draft,
    archived,
  }: NewsQueryDto) {
    const term = search?.trim();
    const where: Prisma.NewsWhereInput = {
      archivedAt: archived ? { not: null } : null,
    };
    if (!draft) {
      where.isDraft = false;
      where.publishDate = { lte: new Date() };
    }
    if (category) {
      where.category = category;
    }
    if (term) {
      where.OR = [
        { title: { contains: term, mode: 'insensitive' } },
        { details: { contains: term, mode: 'insensitive' } },
      ];
    }
    const [items, total] = await this.prisma.$transaction([
      this.prisma.news.findMany({
        where,
        skip: skipFor(page, limit),
        take: limit,
        orderBy: archived ? { archivedAt: 'desc' } : { publishDate: 'desc' },
      }),
      this.prisma.news.count({ where }),
    ]);
    return paginated(items, total, page, limit);
  }

  /**
   * Published news per category between two Kyiv days. Archived news count too,
   * unless they went to the archive before their date and never came out.
   */
  async stats({ from, to }: NewsStatsQueryDto) {
    const rows = await this.prisma.news.groupBy({
      by: ['category'],
      where: {
        isDraft: false,
        publishDate: { ...kyivDaysFilter(from, to), lte: new Date() },
        OR: [
          { archivedAt: null },
          { archivedAt: { gt: this.prisma.news.fields.publishDate } },
        ],
      },
      _count: { _all: true },
    });
    return {
      total: rows.reduce((sum, r) => sum + r._count._all, 0),
      byCategory: Object.fromEntries(
        rows.map((r) => [r.category ?? 'NONE', r._count._all]),
      ),
    };
  }

  /**
   * The big card on the news page: the chosen post, else the latest one.
   * Drafts, scheduled and archived posts never count, so a chosen one that is
   * hidden gives way to the latest published post.
   */
  async findFeatured() {
    const news = await this.prisma.news.findFirst({
      where: {
        isDraft: false,
        archivedAt: null,
        publishDate: { lte: new Date() },
      },
      orderBy: [{ isFeatured: 'desc' }, { publishDate: 'desc' }],
    });
    if (!news) {
      throw new NotFoundException('No published news');
    }
    return news;
  }

  async findOne(id: string) {
    const news = await this.prisma.news.findUnique({ where: { id } });
    if (!news) {
      throw new NotFoundException(`News ${id} not found`);
    }
    return news;
  }

  /** Makes the post the main one on the news page, unsetting the previous one. */
  async feature(id: string) {
    await this.findOne(id);
    // ponytail: two admins clicking at the same moment can leave two chosen
    // posts; the site then shows the newer one and the next click clears it.
    const [, news] = await this.prisma.$transaction([
      this.prisma.news.updateMany({
        where: { isFeatured: true, id: { not: id } },
        data: { isFeatured: false },
      }),
      this.prisma.news.update({ where: { id }, data: { isFeatured: true } }),
    ]);
    return news;
  }

  async unfeature(id: string) {
    await this.findOne(id);
    return this.prisma.news.update({
      where: { id },
      data: { isFeatured: false },
    });
  }

  async update(id: string, { archived, ...data }: UpdateNewsDto) {
    await this.findOne(id);
    return this.prisma.news.update({
      where: { id },
      data: {
        ...data,
        // Restored later, the post comes back as a usual one, not as the main.
        ...(archived && { archivedAt: new Date(), isFeatured: false }),
        ...(archived === false && { archivedAt: null }),
      },
    });
  }

  async remove(id: string) {
    await this.findOne(id);
    return this.prisma.news.delete({ where: { id } });
  }
}
