import { ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { IsBoolean, IsOptional } from 'class-validator';
import { CreateNewsDto } from './create-news.dto';

export class UpdateNewsDto extends PartialType(CreateNewsDto) {
  @ApiPropertyOptional({
    description: 'true — move to the archive, false — restore from it',
  })
  @IsOptional()
  @IsBoolean()
  archived?: boolean;
}
