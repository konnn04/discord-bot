import { basename } from 'node:path';
import { fail, ok, type ActionResult } from '../../actions/types';
import type { LlmTool } from '../llm/llm.types';
import { BaseAiTool, type TrustedToolContext } from './base-ai-tool';

interface CreateFileArgs {
  filename: string;
  content: string;
  description?: string;
}

const MAX_FILE_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_FILES_PER_REQUEST = 5;

/**
 * Allows the AI to generate files (HTML, CSS, JS, TS, Python, JSON, Markdown, etc.)
 * which are staged in a temporary directory and uploaded as Discord attachments.
 */
export class CreateFileTool extends BaseAiTool<
  CreateFileArgs,
  { filename: string; bytes: number }
> {
  readonly id = 'create_file';
  readonly risky = false;

  readonly schema: LlmTool = {
    name: 'create_file',
    description:
      'Tạo một tệp tin (ví dụ: index.html, style.css, script.ts, notes.md, data.json...) để gửi đính kèm trực tiếp vào tin nhắn Discord. Rất hữu ích khi code hoặc nội dung dài hơn 1000 ký tự hoặc khi người dùng yêu cầu xuất file.',
    parameters: {
      type: 'object',
      properties: {
        filename: {
          type: 'string',
          description:
            'Tên file kèm phần mở rộng (chỉ tên file, không chứa đường dẫn, ví dụ: "index.html", "report.md", "utils.ts").',
        },
        content: {
          type: 'string',
          description: 'Toàn bộ nội dung văn bản/mã nguồn của file.',
        },
        description: {
          type: 'string',
          description: 'Mô tả ngắn về mục đích của file (tùy chọn).',
        },
      },
      required: ['filename', 'content'],
    },
  };

  protected parseArgs(raw: Record<string, unknown>): CreateFileArgs {
    const rawName = typeof raw.filename === 'string' ? raw.filename.trim() : '';
    const content = typeof raw.content === 'string' ? raw.content : '';
    const description =
      typeof raw.description === 'string' ? raw.description.trim() : undefined;
    return { filename: rawName, content, description };
  }

  protected async execute(
    args: CreateFileArgs,
    ctx: TrustedToolContext,
  ): Promise<ActionResult<{ filename: string; bytes: number }>> {
    if (ctx.generatedFiles.length >= MAX_FILES_PER_REQUEST) {
      return fail(
        `Đã đạt giới hạn tối đa ${MAX_FILES_PER_REQUEST} file trong một lượt trả lời.`,
      );
    }

    // Strip any directory traversal attempts and sanitize unsafe characters
    const safeName = basename(args.filename)
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 80);

    if (!safeName || safeName === '.' || safeName === '..') {
      return fail('Tên file không hợp lệ.');
    }

    const bytes = Buffer.byteLength(args.content, 'utf8');
    if (bytes === 0) {
      return fail('Nội dung file không được để trống.');
    }
    if (bytes > MAX_FILE_BYTES) {
      return fail('File vượt quá giới hạn dung lượng 2MB.');
    }

    ctx.generatedFiles.push({
      filename: safeName,
      content: args.content,
      description: args.description,
    });

    return ok(
      `Đã chuẩn bị file \`${safeName}\` (${bytes} bytes) để đính kèm vào tin nhắn trả lời.`,
      { filename: safeName, bytes },
    );
  }
}
