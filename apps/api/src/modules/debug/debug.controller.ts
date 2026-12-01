import {
  Body,
  Controller,
  Delete,
  Get,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import {
  getDebugLogService,
  type DebugLogCategory,
  type DebugLogLevel,
  type GlobalDebugConfig,
} from './debug-log.service';

@Controller('debug')
@UseGuards(AuthGuard)
export class DebugController {
  @Get('logs')
  getLogs(
    @Query('guildId') guildId?: string,
    @Query('category') category?: string,
    @Query('level') level?: string,
    @Query('search') search?: string,
    @Query('limit') limit?: string,
  ) {
    const data = getDebugLogService().query({
      guildId: guildId || undefined,
      category: (category as DebugLogCategory | 'all') || 'all',
      level: (level as DebugLogLevel | 'all') || 'all',
      search: search || undefined,
      limit: limit ? parseInt(limit, 10) : 100,
    });
    return { success: true, data };
  }

  @Delete('logs')
  clearLogs(@Query('guildId') guildId?: string) {
    const cleared = getDebugLogService().clear(guildId);
    return { success: true, data: { cleared } };
  }

  @Get('config')
  getConfig() {
    return {
      success: true,
      data: getDebugLogService().getGlobalConfig(),
    };
  }

  @Put('config')
  updateConfig(@Body() body: Partial<GlobalDebugConfig>) {
    return {
      success: true,
      data: getDebugLogService().updateGlobalConfig(body),
    };
  }
}
