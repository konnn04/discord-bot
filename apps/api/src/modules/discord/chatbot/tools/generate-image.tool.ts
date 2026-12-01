import { basename } from 'node:path';
import sharp from 'sharp';
import { fail, ok, type ActionResult } from '../../actions/types';
import type { LlmTool } from '../llm/llm.types';
import { BaseAiTool, type TrustedToolContext } from './base-ai-tool';

interface GenerateImageArgs {
  prompt: string;
  aspectRatio: '1:1' | '16:9' | '9:16' | '4:3';
  style?: string;
  filename: string;
}

const ASPECT_DIMENSIONS: Record<
  GenerateImageArgs['aspectRatio'],
  { width: number; height: number }
> = {
  '1:1': { width: 1024, height: 1024 },
  '16:9': { width: 1280, height: 720 },
  '9:16': { width: 720, height: 1280 },
  '4:3': { width: 1024, height: 768 },
};

const MAX_FILES_PER_REQUEST = 5;

/**
 * Generates high-quality raster images (illustrations, animals, characters,
 * scenes, memes, artwork) via Pollinations Flux — 100% free and provider-agnostic
 * (works seamlessly whether the chatbot uses Gemini, DeepSeek, or OpenRouter).
 */
export class GenerateImageTool extends BaseAiTool<
  GenerateImageArgs,
  { filename: string; bytes: number; width: number; height: number }
> {
  readonly id = 'generate_image';
  readonly risky = false;
  readonly isHeavy = true;

  readonly schema: LlmTool = {
    name: 'generate_image',
    description:
      'Tạo ảnh nghệ thuật/minh họa thật bằng AI (mèo, nhân vật, anime, meme, phong cảnh, chân dung, ảnh tả thực...). Luôn viết tham số prompt bằng TIẾNG ANH chi tiết để ảnh đẹp nhất. (Nếu cần vẽ sơ đồ, biểu đồ hoặc poster có nhiều chữ tiếng Việt thì dùng draw_svg).',
    parameters: {
      type: 'object',
      properties: {
        prompt: {
          type: 'string',
          description:
            'Mô tả hình ảnh chi tiết bằng TIẾNG ANH (chủ thể, ánh sáng, bố cục, chi tiết, màu sắc). Ví dụ: "A cute fluffy orange tabby cat wearing tiny round glasses, sitting on a cozy wooden desk, warm studio lighting, detailed digital illustration".',
        },
        aspect_ratio: {
          type: 'string',
          enum: ['1:1', '16:9', '9:16', '4:3'],
          description: 'Tỉ lệ khung hình (mặc định "1:1").',
        },
        style: {
          type: 'string',
          description:
            'Phong cách tùy chọn (ví dụ: "anime", "realistic", "watercolor", "pixel art", "cyberpunk", "comic meme").',
        },
        filename: {
          type: 'string',
          description: 'Tên file ảnh PNG (mặc định "generated.png").',
        },
      },
      required: ['prompt'],
    },
  };

  protected parseArgs(raw: Record<string, unknown>): GenerateImageArgs {
    const prompt = typeof raw.prompt === 'string' ? raw.prompt.trim() : '';
    const ar = raw.aspect_ratio;
    const aspectRatio: GenerateImageArgs['aspectRatio'] =
      ar === '16:9' || ar === '9:16' || ar === '4:3' ? ar : '1:1';
    const style =
      typeof raw.style === 'string' && raw.style.trim()
        ? raw.style.trim()
        : undefined;
    const rawName =
      typeof raw.filename === 'string' && raw.filename.trim()
        ? raw.filename.trim()
        : 'generated.png';
    const cleanBase = basename(rawName)
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .replace(/\.(png|jpe?g|webp)$/i, '')
      .slice(0, 60);
    const filename = `${cleanBase || 'generated'}.png`;

    return { prompt, aspectRatio, style, filename };
  }

  protected async execute(
    args: GenerateImageArgs,
    ctx: TrustedToolContext,
  ): Promise<
    ActionResult<{
      filename: string;
      bytes: number;
      width: number;
      height: number;
    }>
  > {
    if (ctx.generatedFiles.length >= MAX_FILES_PER_REQUEST) {
      return fail(
        `Đã đạt giới hạn tối đa ${MAX_FILES_PER_REQUEST} tệp/ảnh trong một lượt trả lời.`,
      );
    }

    if (!args.prompt) {
      return fail('Thiếu mô tả hình ảnh (prompt).');
    }

    const { width, height } = ASPECT_DIMENSIONS[args.aspectRatio];
    const fullPrompt = args.style
      ? `${args.prompt}, ${args.style} style`
      : args.prompt;
    const seed = Math.floor(Math.random() * 1_000_000_000);

    const url =
      `https://image.pollinations.ai/prompt/${encodeURIComponent(fullPrompt)}` +
      `?width=${width}&height=${height}&model=flux&nologo=true&seed=${seed}`;

    try {
      const res = await fetch(url, {
        headers: {
          Accept: 'image/*',
          'User-Agent': 'FoxyBot-Discord/1.0',
        },
        signal: AbortSignal.timeout(45_000),
      });

      if (!res.ok) {
        return fail(`Không thể tạo ảnh (HTTP ${res.status}). Hãy thử lại sau.`);
      }

      const contentType = res.headers.get('content-type') || '';
      if (!contentType.startsWith('image/')) {
        return fail('Dịch vụ tạo ảnh trả về định dạng không hợp lệ.');
      }

      const rawBuf = Buffer.from(await res.arrayBuffer());
      if (rawBuf.length < 1024) {
        return fail('Ảnh trả về quá nhỏ hoặc bị lỗi.');
      }

      // Normalize to clean PNG via sharp
      const pngBuf = await sharp(rawBuf)
        .png({ compressionLevel: 8 })
        .toBuffer();

      ctx.generatedFiles.push({
        filename: args.filename,
        content: pngBuf.toString('base64'),
        encoding: 'base64',
        mimeType: 'image/png',
        description: fullPrompt,
      });

      return ok(
        `Đã tạo xong ảnh \`${args.filename}\` (${width}x${height}, ${Math.round(pngBuf.length / 1024)}KB). Ảnh sẽ được đính kèm trực tiếp vào tin nhắn follow-up.`,
        { filename: args.filename, bytes: pngBuf.length, width, height },
      );
    } catch (err) {
      return fail(`Lỗi khi tạo ảnh AI: ${String(err)}`);
    }
  }
}
