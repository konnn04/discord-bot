import { Logger } from '@nestjs/common';

export interface EmbeddingOptions {
  provider?: 'gemini' | 'deepseek' | 'agentrouter' | 'openrouter';
  apiKey?: string;
  baseUrl?: string;
}

const logger = new Logger('EmbeddingService');

/**
 * Generates a dense vector embedding for semantic RAG search.
 * Prefers Gemini `text-embedding-004`, then OpenAI-compatible `/embeddings`.
 * Always fails gracefully (returns null) so keyword/entity RAG continues to work.
 */
export async function generateEmbedding(
  text: string,
  opts?: EmbeddingOptions,
): Promise<number[] | null> {
  const input = text.trim().slice(0, 4000);
  if (!input) return null;

  // 1. Try Gemini Embedding API if Gemini key is available
  const geminiKey =
    (opts?.provider === 'gemini' ? opts.apiKey : undefined) ||
    process.env.GEMINI_API_KEY;

  if (geminiKey) {
    try {
      const model = process.env.GEMINI_EMBEDDING_MODEL || 'text-embedding-004';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:embedContent?key=${encodeURIComponent(geminiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: `models/${model}`,
          content: { parts: [{ text: input }] },
        }),
        signal: AbortSignal.timeout(8000),
      });

      if (res.ok) {
        const data = (await res.json()) as {
          embedding?: { values?: number[] };
        };
        const values = data?.embedding?.values;
        if (Array.isArray(values) && values.length > 0) {
          return values;
        }
      }
    } catch (err) {
      logger.debug(`Gemini embedding failed, falling back: ${String(err)}`);
    }
  }

  // 2. Try OpenAI-compatible embeddings endpoint (OpenRouter / OpenAI)
  const openaiKey =
    (opts?.provider === 'agentrouter' || opts?.provider === 'openrouter'
      ? opts.apiKey
      : undefined) ||
    process.env.OPENAI_API_KEY ||
    process.env.OPENROUTER_API_KEY;

  if (openaiKey) {
    try {
      const rawBase =
        opts?.baseUrl ||
        process.env.OPENAI_EMBEDDING_BASE_URL ||
        (process.env.OPENAI_API_KEY
          ? 'https://api.openai.com/v1'
          : 'https://openrouter.ai/api/v1');
      const base = rawBase.replace(/\/+$/, '');
      const url = base.endsWith('/v1')
        ? `${base}/embeddings`
        : `${base}/v1/embeddings`;
      const model =
        process.env.EMBEDDING_MODEL || 'openai/text-embedding-3-small';

      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${openaiKey}`,
        },
        body: JSON.stringify({ model, input }),
        signal: AbortSignal.timeout(8000),
      });

      if (res.ok) {
        const data = (await res.json()) as {
          data?: Array<{ embedding?: number[] }>;
        };
        const values = data?.data?.[0]?.embedding;
        if (Array.isArray(values) && values.length > 0) {
          return values;
        }
      }
    } catch (err) {
      logger.debug(`OpenAI-compatible embedding failed: ${String(err)}`);
    }
  }

  return null;
}

/** Fast cosine similarity in [0, 1] (clamped for non-negative ranking). */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const va = a[i];
    const vb = b[i];
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0) return 0;
  return Math.max(0, dot / denom);
}
