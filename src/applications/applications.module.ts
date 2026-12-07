import { Module } from '@nestjs/common';
import { ApplicationPolicy } from './application.policy';
import { ApplicationsController } from './applications.controller';
import { ApplicationsService } from './applications.service';

@Module({
  controllers: [ApplicationsController],
  providers: [ApplicationsService, ApplicationPolicy],
})
export class ApplicationsModule {}
