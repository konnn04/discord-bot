import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { getDebugLogService } from './debug-log.service';

/**
 * Global NestJS exception filter that captures unexpected 5xx errors and
 * unhandled exceptions into the in-memory DebugLogService while preserving
 * standard HTTP JSON error responses.
 */
@Catch()
export class DebugExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request>();

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    const responseBody =
      exception instanceof HttpException
        ? exception.getResponse()
        : {
            statusCode: status,
            message:
              exception instanceof Error
                ? exception.message
                : 'Internal server error',
          };

    // Capture server errors (5xx) into DebugLogService
    if (status >= 500) {
      const guildMatch = req?.url?.match(/\/guilds\/(\d+)/);
      const guildId = guildMatch?.[1] ?? null;
      const errMsg =
        exception instanceof Error
          ? `${exception.message}\n${exception.stack ?? ''}`
          : String(exception);

      getDebugLogService().capture({
        guildId,
        category: 'error',
        level: 'error',
        title: `HTTP ${status} ${req?.method ?? ''} ${req?.url ?? ''}`,
        message: errMsg.slice(0, 2000),
      });
    }

    if (res && typeof res.status === 'function' && !res.headersSent) {
      res.status(status).json(
        typeof responseBody === 'string'
          ? { statusCode: status, message: responseBody }
          : responseBody,
      );
    }
  }
}
