import { fail, ok, type ActionResult } from '../../actions/types';
import type { LlmTool } from '../llm/llm.types';
import { BaseAiTool, type TrustedToolContext } from './base-ai-tool';

interface WebSearchArgs {
  query: string;
  count?: number;
}

export interface BraveSearchResultItem {
  title: string;
  url: string;
  description: string;
}

interface BraveApiResponse {
  web?: {
    results?: Array<{
      title?: string;
      url?: string;
      description?: string;
    }>;
  };
}

/**
 * Web Search tool powered by Brave Search API.
 * Uses guild-specific `chatbot.braveApiKey` with fallback to `process.env.BRAVE_API_KEY`.
 */
export class WebSearchTool extends BaseAiTool<
  WebSearchArgs,
  BraveSearchResultItem[]
> {
  readonly id = 'web_search';
  readonly risky = false;
  readonly isHeavy = true;

  readonly schema: LlmTool = {
    name: 'web_search',
    description:
      'Tìm kiếm thông tin trên Internet bằng Brave Search API. Rất hữu ích khi cần tra cứu tin tức mới, xác minh tên bài hát/ca sĩ/album chính xác, kiến thức cập nhật hoặc tìm liên kết tham khảo.',
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Từ khóa tìm kiếm (ngắn gọn, rõ ràng).',
        },
        count: {
          type: 'integer',
          description: 'Số lượng kết quả cần lấy (từ 1 đến 8, mặc định 5).',
          minimum: 1,
          maximum: 8,
        },
      },
      required: ['query'],
    },
  };

  protected parseArgs(raw: Record<string, unknown>): WebSearchArgs {
    const query = typeof raw.query === 'string' ? raw.query.trim() : '';
    const count =
      raw.count != null
        ? Math.min(8, Math.max(1, Number(raw.count) || 5))
        : 5;
    return { query, count };
  }

  protected async execute(
    args: WebSearchArgs,
    ctx: TrustedToolContext,
  ): Promise<ActionResult<BraveSearchResultItem[]>> {
    if (!args.query) {
      return fail('Vui lòng cung cấp từ khóa tìm kiếm.');
    }

    const apiKey =
      ctx.settings.chatbot?.braveApiKey?.trim() ||
      process.env.SEARCH_BRAVE_API_KEY?.trim() ||
      process.env.BRAVE_API_KEY?.trim();

    if (!apiKey) {
      return fail(
        'Chưa cấu hình Brave Search API Key (nhập trong Cài đặt -> Chat với AI hoặc biến môi trường SEARCH_BRAVE_API_KEY).',
      );
    }

    try {
      const params = new URLSearchParams({
        q: args.query,
        count: String(args.count ?? 5),
      });
      const res = await fetch(
        `https://api.search.brave.com/res/v1/web/search?${params.toString()}`,
        {
          headers: {
            Accept: 'application/json',
            'X-Subscription-Token': apiKey,
          },
          signal: AbortSignal.timeout(12_000),
        },
      );

      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          return fail('Brave Search API Key không hợp lệ hoặc đã hết hạn.');
        }
        if (res.status === 429) {
          return fail('Brave Search API đang bị giới hạn tốc độ (429).');
        }
        return fail(`Lỗi Brave Search API: HTTP ${res.status}`);
      }

      const data = (await res.json()) as BraveApiResponse;
      const rawResults = data?.web?.results ?? [];
      const items: BraveSearchResultItem[] = rawResults
        .filter((r) => r.title && r.url)
        .slice(0, args.count ?? 5)
        .map((r) => ({
          title: String(r.title).trim(),
          url: String(r.url).trim(),
          description: String(r.description ?? '').trim().slice(0, 260),
        }));

      if (items.length === 0) {
        return ok(`Không tìm thấy kết quả nào cho "${args.query}".`, []);
      }

      const lines = items.map(
        (item, idx) =>
          `${idx + 1}. **${item.title}**\n   URL: ${item.url}\n   ${item.description}`,
      );

      return ok(
        `Kết quả tìm kiếm Brave cho "${args.query}":\n${lines.join('\n')}`,
        items,
      );
    } catch (err) {
      return fail(`Không thể kết nối Brave Search API: ${String(err)}`);
    }
  }
}
