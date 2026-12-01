import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaModule } from './database/prisma.module';
import { AuthModule } from './auth/auth.module';
import { BotModule } from './bot/bot.module';
import { UploadModule } from './upload/upload.module';
import { EventModule } from './modules/event/event.module';
import { EventDetailsModule } from './modules/event-details/event-details.module';
import { PartnerModule } from './modules/partner/partner.module';
import { FundraiserModule } from './modules/fundraiser/fundraiser.module';
import { UserModule } from './modules/user/user.module';
import { DepartmentModule } from './modules/department/department.module';
import { DepartmentMemberModule } from './modules/department_member/department_member.module';
import { DepartmentHeadModule } from './modules/department_head/department_head.module';
import { NewsModule } from './modules/news/news.module';
import { ApplicantModule } from './modules/applicant/applicant.module';
import { FactsModule } from './modules/facts/facts.module';
import { ChannelModule } from './modules/channel/channel.module';
import { ProjectParticipantModule } from './modules/project_participant/project_participant.module';
import { BotUserModule } from './modules/bot-user/bot-user.module';
import { VotingModule } from './modules/voting/voting.module';
import { BroadcastModule } from './modules/broadcast/broadcast.module';
import { BlockedUsersModule } from './modules/blocked-users/blocked-users.module';
import { InterviewModule } from './modules/interview/interview.module';
import { MerchModule } from './modules/merch/merch.module';
import { ShariModule } from './modules/shari/shari.module';
import { BonusModule } from './modules/bonus/bonus.module';
import { throttlerOptions } from './common/throttle';
import { validateEnv } from './config/env.validation';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    ThrottlerModule.forRoot(throttlerOptions()),
    PrismaModule,
    AuthModule,
    BotModule,
    UploadModule,
    EventModule,
    EventDetailsModule,
    PartnerModule,
    FundraiserModule,
    UserModule,
    DepartmentModule,
    DepartmentMemberModule,
    DepartmentHeadModule,
    NewsModule,
    ApplicantModule,
    FactsModule,
    ChannelModule,
    ProjectParticipantModule,
    BotUserModule,
    VotingModule,
    BroadcastModule,
    BlockedUsersModule,
    InterviewModule,
    MerchModule,
    ShariModule,
    BonusModule,
  ],
  controllers: [AppController],
  providers: [AppService, { provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
