import { basename } from 'node:path';
import sharp from 'sharp';
import { fail, ok, type ActionResult } from '../../actions/types';
import type { LlmTool } from '../llm/llm.types';
import { BaseAiTool, type TrustedToolContext } from './base-ai-tool';

interface DrawSvgArgs {
  svg: string;
  width: number;
  height: number;
  background: string;
  filename: string;
  caption?: string;
}

const MAX_SVG_BYTES = 200 * 1024; // 200 KB
const MAX_FILES_PER_REQUEST = 5;

/**
 * Strips potentially unsafe constructs from LLM-generated SVG before passing
 * to librsvg/sharp (no scripts, no foreignObject, no external network URLs).
 */
export function sanitizeSvgMarkup(raw: string): string {
  let svg = raw.trim();

  // Extract <svg ...>...</svg> if wrapped in markdown fences or extra text
  const match = svg.match(/<svg[\s\S]*<\/svg>/i);
  if (match) svg = match[0];

  // Remove script, foreignObject, and inline event handlers
  svg = svg
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '')
    // Block external href/xlink:href to prevent SSRF via librsvg
    .replace(
      /\s(?:xlink:)?href\s*=\s*(?:"https?:\/\/[^"]*"|'https?:\/\/[^']*')/gi,
      '',
    );

  // Ensure xmlns is declared so librsvg parses it cleanly
  if (/<svg\b/i.test(svg) && !/xmlns\s*=/i.test(svg)) {
    svg = svg.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }

  return svg;
}

/**
 * Allows ANY LLM (Gemini, DeepSeek, OpenRouter...) to draw vector illustrations,
 * diagrams, charts, cards, or logos in SVG and render them to crisp PNG images
 * using `sharp` (100% free, zero external image API required).
 */
export class DrawSvgTool extends BaseAiTool<
  DrawSvgArgs,
  { filename: string; bytes: number; width: number; height: number }
> {
  readonly id = 'draw_svg';
  readonly risky = false;
  readonly isHeavy = true;

  readonly schema: LlmTool = {
    name: 'draw_svg',
    description:
      'Vẽ hình minh họa, sơ đồ, biểu đồ, logo, hình học hoặc poster bằng mã SVG rồi render thành ảnh PNG sắc nét gửi trực tiếp lên Discord. Dùng công cụ này khi người dùng yêu cầu "vẽ ...", "tạo sơ đồ ...", "vẽ biểu đồ ...", "thiết kế banner/card ...".',
    parameters: {
      type: 'object',
      properties: {
        svg: {
          type: 'string',
          description:
            'Mã SVG hoàn chỉnh bắt đầu bằng <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 W H"> và kết thúc bằng </svg>. Nên dùng màu sắc hài hòa, font sans-serif rõ ràng, bố cục cân đối và có nền đẹp.',
        },
        width: {
          type: 'integer',
          description: 'Chiều rộng ảnh PNG đầu ra (128–2048, mặc định 1024).',
          minimum: 128,
          maximum: 2048,
        },
        height: {
          type: 'integer',
          description: 'Chiều cao ảnh PNG đầu ra (128–2048, mặc định 768).',
          minimum: 128,
          maximum: 2048,
        },
        background: {
          type: 'string',
          description:
            'Màu nền hex (ví dụ "#0f172a", "#ffffff") hoặc "transparent". Mặc định "#0f172a".',
        },
        filename: {
          type: 'string',
          description: 'Tên file ảnh (mặc định "drawing.png").',
        },
        caption: {
          type: 'string',
          description: 'Chú thích ngắn cho bức vẽ (tùy chọn).',
        },
      },
      required: ['svg'],
    },
  };

  protected parseArgs(raw: Record<string, unknown>): DrawSvgArgs {
    const svg = typeof raw.svg === 'string' ? raw.svg : '';
    const width = Math.min(2048, Math.max(128, Number(raw.width) || 1024));
    const height = Math.min(2048, Math.max(128, Number(raw.height) || 768));
    const background =
      typeof raw.background === 'string' && raw.background.trim()
        ? raw.background.trim()
        : '#0f172a';
    const rawName =
      typeof raw.filename === 'string' && raw.filename.trim()
        ? raw.filename.trim()
        : 'drawing.png';
    const cleanBase = basename(rawName)
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .replace(/\.(svg|jpe?g|webp|png)$/i, '')
      .slice(0, 60);
    const filename = `${cleanBase || 'drawing'}.png`;
    const caption =
      typeof raw.caption === 'string' ? raw.caption.trim() : undefined;

    return { svg, width, height, background, filename, caption };
  }

  protected async execute(
    args: DrawSvgArgs,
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

    const cleanSvg = sanitizeSvgMarkup(args.svg);
    if (!/<svg\b/i.test(cleanSvg) || !/<\/svg>/i.test(cleanSvg)) {
      return fail('Mã SVG không hợp lệ (thiếu thẻ <svg>...</svg>).');
    }

    if (Buffer.byteLength(cleanSvg, 'utf8') > MAX_SVG_BYTES) {
      return fail('Mã SVG vượt quá giới hạn 200KB.');
    }

    try {
      let pipeline = sharp(Buffer.from(cleanSvg, 'utf8'), {
        density: 144,
      }).resize({
        width: args.width,
        height: args.height,
        fit: 'inside',
        withoutEnlargement: false,
      });

      if (args.background.toLowerCase() !== 'transparent') {
        pipeline = pipeline.flatten({ background: args.background });
      }

      const pngBuffer = await pipeline.png({ compressionLevel: 8 }).toBuffer();

      ctx.generatedFiles.push({
        filename: args.filename,
        content: pngBuffer.toString('base64'),
        encoding: 'base64',
        mimeType: 'image/png',
        description: args.caption,
      });

      return ok(
        `Đã vẽ và render xong ảnh \`${args.filename}\` (${args.width}x${args.height}, ${Math.round(pngBuffer.length / 1024)}KB). Ảnh sẽ được đính kèm trực tiếp vào tin nhắn trả lời.`,
        {
          filename: args.filename,
          bytes: pngBuffer.length,
          width: args.width,
          height: args.height,
        },
      );
    } catch (err) {
      return fail(
        `Không thể render SVG sang PNG (kiểm tra lại cú pháp XML/SVG): ${String(err)}`,
      );
    }
  }
}
