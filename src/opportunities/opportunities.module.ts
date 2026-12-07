import { Module } from '@nestjs/common';
import { OpportunitiesController } from './opportunities.controller';
import { OpportunitiesService } from './opportunities.service';
import { OpportunityPolicy } from './opportunity.policy';

@Module({
  controllers: [OpportunitiesController],
  providers: [OpportunitiesService, OpportunityPolicy],
})
export class OpportunitiesModule {}
