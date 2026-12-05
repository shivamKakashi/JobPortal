import { Module } from '@nestjs/common';
import {
  AdminApplicationsController,
  AdminStudentsController,
  PipelineController,
  ReapplyGrantsController,
  StudentApplicationsController,
  TalentController,
} from './applications.controller';
import { ApplicationsService } from './applications.service';
import { OversightService } from './oversight.service';
import { TalentService } from './talent.service';

@Module({
  controllers: [StudentApplicationsController, PipelineController, TalentController, ReapplyGrantsController, AdminStudentsController, AdminApplicationsController],
  providers: [ApplicationsService, TalentService, OversightService],
  exports: [ApplicationsService, TalentService],
})
export class ApplicationsModule {}
