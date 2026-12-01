import { Global, Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { AuthModule } from '../auth/auth.module';
import { DebugController } from './debug.controller';
import { DebugExceptionFilter } from './debug-exception.filter';
import { DebugLogService, getDebugLogService } from './debug-log.service';

@Global()
@Module({
  imports: [AuthModule],
  controllers: [DebugController],
  providers: [
    {
      provide: DebugLogService,
      useFactory: () => getDebugLogService(),
    },
    {
      provide: APP_FILTER,
      useClass: DebugExceptionFilter,
    },
  ],
  exports: [DebugLogService],
})
export class DebugModule {}
