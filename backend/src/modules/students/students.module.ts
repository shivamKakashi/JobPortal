import { Global, Module } from '@nestjs/common';
import { SkillsController, StudentProfileController } from './students.controller';
import { StudentProfileService } from './student-profile.service';

/** Global so auth (/auth/me completion), applications and talent search can load profiles. */
@Global()
@Module({
  controllers: [StudentProfileController, SkillsController],
  providers: [StudentProfileService],
  exports: [StudentProfileService],
})
export class StudentsModule {}
