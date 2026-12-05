import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { and, eq, isNull, lte, sql } from 'drizzle-orm';
import { env } from '../../config/env';
import { DbService } from '../../db/db.service';
import { applications, jobs, savedJobs } from '../../db/schema';
import { NotificationsService } from '../notifications/notifications.service';

const POLL_MS = 60_000;
const REMINDER_HOURS = 48;

/**
 * PRD §8.9 "A job closes automatically at its deadline" and §5.4 "Job closing in 48 h,
 * saved but not applied". Closing keeps applications as they are.
 */
@Injectable()
export class JobDeadlineWorker implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(JobDeadlineWorker.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    private readonly dbs: DbService,
    private readonly notifications: NotificationsService,
  ) {}

  onApplicationBootstrap(): void {
    if (process.env.WORKERS === 'off' || env().NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.tick(), POLL_MS);
    void this.tick();
  }

  onApplicationShutdown(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await this.closeExpired();
      await this.remindSaved();
    } catch (err) {
      this.logger.error(`Deadline tick failed: ${(err as Error).message}`);
    } finally {
      this.running = false;
    }
  }

  async closeExpired(): Promise<number> {
    const closed = await this.dbs.tx((tx) =>
      tx
        .update(jobs)
        .set({ status: 'CLOSED', closedReason: 'DEADLINE_PASSED', version: sql`${jobs.version} + 1` })
        .where(and(eq(jobs.status, 'PUBLISHED'), lte(jobs.applicationDeadline, new Date())))
        .returning({ id: jobs.id }),
    );
    if (closed.length) this.logger.log(`Closed ${closed.length} job(s) at their deadline`);
    return closed.length;
  }

  async remindSaved(): Promise<void> {
    const soon = new Date(Date.now() + REMINDER_HOURS * 3_600_000);
    const due = await this.dbs.read((db) =>
      db
        .select({ userId: savedJobs.userId, jobId: savedJobs.jobId, title: jobs.title, deadline: jobs.applicationDeadline })
        .from(savedJobs)
        .innerJoin(jobs, eq(jobs.id, savedJobs.jobId))
        .where(
          and(
            isNull(savedJobs.deadlineReminderSentAt),
            eq(jobs.status, 'PUBLISHED'),
            lte(jobs.applicationDeadline, soon),
            sql`not exists (select 1 from ${applications} a where a.job_id = ${savedJobs.jobId} and a.student_user_id = ${savedJobs.userId})`,
          ),
        )
        .limit(200),
    );
    for (const d of due) {
      await this.dbs.tx(async (tx) => {
        const [marked] = await tx
          .update(savedJobs)
          .set({ deadlineReminderSentAt: new Date() })
          .where(and(eq(savedJobs.userId, d.userId), eq(savedJobs.jobId, d.jobId), isNull(savedJobs.deadlineReminderSentAt)))
          .returning({ jobId: savedJobs.jobId });
        if (!marked) return;
        await this.notifications.notify(tx, {
          userIds: [d.userId],
          type: 'JOB_CLOSING_SOON',
          title: `Applications for ${d.title} close soon`,
          body: `You saved this job. Applications close on ${d.deadline.toISOString().slice(0, 16).replace('T', ' ')} UTC.`,
          data: { jobId: d.jobId },
          link: `/jobs/${d.jobId}`,
        });
      });
    }
  }
}
