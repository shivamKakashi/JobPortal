import { Controller, Get, HttpCode } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AppError } from '../../common/errors/app-error';
import { Public } from '../../common/security/decorators';
import { DbService } from '../../db/db.service';

@ApiTags('Health')
@Public()
@Controller('health')
export class HealthController {
  constructor(private readonly dbs: DbService) {}

  @ApiOperation({ summary: 'Process is up' })
  @Get('live')
  @HttpCode(200)
  live() {
    return { status: 'ok' };
  }

  @ApiOperation({ summary: 'Database is reachable', description: '503 SERVICE_UNAVAILABLE when it is not.' })
  @Get('ready')
  async ready() {
    if (!(await this.dbs.ping())) throw new AppError('SERVICE_UNAVAILABLE', 'Database unreachable');
    return { status: 'ok', database: 'ok' };
  }
}
