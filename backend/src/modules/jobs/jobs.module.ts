import { Global, Module } from '@nestjs/common';
import { JobDeadlineWorker } from './job-deadline.worker';
import { CompanyJobsController, JobsController } from './jobs.controller';
import { JobsService } from './jobs.service';

@Global()
@Module({
  controllers: [JobsController, CompanyJobsController],
  providers: [JobsService, JobDeadlineWorker],
  exports: [JobsService],
})
export class JobsModule {}
