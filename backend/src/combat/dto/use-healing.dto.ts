import { IsOptional, IsUUID } from 'class-validator';

export class UseHealingDto {
  @IsUUID()
  campaignId: string;

  /** A quién; sin él, a uno mismo */
  @IsOptional()
  @IsUUID()
  targetId?: string;
}
