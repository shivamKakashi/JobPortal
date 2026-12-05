import { Body, Controller, Delete, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import type { Actor } from '../../common/context/request-context';
import { Idempotent } from '../../common/http/idempotency.interceptor';
import { ApiZodBody } from '../../common/http/openapi';
import { LIMITS, RateLimit } from '../../common/http/rate-limit';
import { CurrentActor } from '../../common/security/decorators';
import { UuidPipe, ZodPipe } from '../../common/validation/zod.pipe';
import { filePurpose } from '../../db/schema';
import { FilesService } from './files.service';

const UploadBody = z.strictObject({
  purpose: z.enum(filePurpose.enumValues),
  filename: z.string().trim().min(1).max(255),
  contentType: z.string().trim().min(3).max(150),
  sizeBytes: z.number().int().positive(),
});

const DownloadQuery = z.object({ disposition: z.enum(['attachment', 'inline']).default('attachment') });

/** PRD §7.5 / §8.7: two-phase uploads to private storage. */
@ApiTags('Files')
@Controller('files')
export class FilesController {
  constructor(private readonly files: FilesService) {}

  @ApiOperation({
    summary: 'Start an upload',
    description: 'Returns a signed uploadUrl (15 min). PUT the bytes there with the given headers, then call complete.',
  })
  @ApiZodBody(UploadBody)
  @RateLimit(LIMITS.fileUploadInit)
  @Idempotent()
  @Post('uploads')
  init(@CurrentActor() actor: Actor, @Body(new ZodPipe(UploadBody)) body: z.output<typeof UploadBody>) {
    return this.files.initUpload(actor, body);
  }

  @ApiOperation({ summary: 'Finish an upload', description: 'Queues the type check and virus scan. Poll GET /files/{fileId}.' })
  @Post(':fileId/complete')
  @HttpCode(202)
  complete(@CurrentActor() actor: Actor, @Param('fileId', UuidPipe) fileId: string) {
    return this.files.complete(actor, fileId);
  }

  @ApiOperation({ summary: 'File status' })
  @Get(':fileId')
  get(@CurrentActor() actor: Actor, @Param('fileId', UuidPipe) fileId: string) {
    return this.files.get(actor, fileId);
  }

  @ApiOperation({
    summary: 'Signed download link (5 min)',
    description:
      '409 FILE_SCAN_PENDING while scanning; 422 FILE_REJECTED; 404 without access. ' +
      '?disposition=inline returns a link the browser displays (PDF and images only; `inline` in the response says whether it was granted).',
  })
  @ApiQuery({ name: 'disposition', required: false, enum: ['attachment', 'inline'] })
  @Get(':fileId/download')
  download(
    @CurrentActor() actor: Actor,
    @Param('fileId', UuidPipe) fileId: string,
    @Query(new ZodPipe(DownloadQuery)) q: z.output<typeof DownloadQuery>,
  ) {
    return this.files.download(actor, fileId, q.disposition === 'inline');
  }

  @ApiOperation({ summary: 'Delete a file', description: '409 RESUME_IN_USE while a resume or application uses it.' })
  @Delete(':fileId')
  @HttpCode(204)
  async remove(@CurrentActor() actor: Actor, @Param('fileId', UuidPipe) fileId: string): Promise<void> {
    await this.files.remove(actor, fileId);
  }
}
