import { createDefaultGuildSettings } from 'shared/src/types/settings.types';
import { cosineSimilarity } from './embedding.service';
import { parseAiResponsePayload, splitTextChunks } from './response-dispatcher';
import { CreateFileTool } from './tools/create-file.tool';
import type { TrustedToolContext } from './tools/base-ai-tool';

function makeTrustedCtx(
  overrides: Partial<TrustedToolContext> = {},
): TrustedToolContext {
  const settings = createDefaultGuildSettings('g1');
  return {
    message: { channelId: 'c1' } as any,
    guild: { id: 'g1', name: 'Test Guild' } as any,
    sender: null,
    senderId: 'u1',
    senderIsAdmin: false,
    senderRoleIds: new Set<string>(),
    settings,
    deps: {},
    generatedFiles: [],
    ...overrides,
  };
}

describe('AI Structured Protocol & Tool Engine', () => {
  describe('parseAiResponsePayload', () => {
    it('parses full structured response with reply blocks, files, ref, actions, remember', () => {
      const raw = JSON.stringify({
        reply: [
          { type: 'text', content: 'Chào bạn!' },
          { type: 'embed', title: 'Kết quả', description: 'Chi tiết' },
        ],
        ref: [{ label: 'Docs', url: 'https://example.com/docs' }],
        actions: [
          { type: 'link_button', label: 'Mở web', url: 'https://example.com' },
        ],
        files: [{ filename: 'index.html', content: '<h1>Hi</h1>' }],
        remember: [{ key: 'konnn', value: 'Chủ server', category: 'user_profile' }],
      });

      const parsed = parseAiResponsePayload(raw);
      expect(parsed.reply).toHaveLength(2);
      expect(parsed.ref).toHaveLength(1);
      expect(parsed.actions).toHaveLength(1);
      expect(parsed.files).toHaveLength(1);
      expect(parsed.remember?.[0].key).toBe('konnn');
    });

    it('splits long text cleanly under maxChunkLength', () => {
      const longText = 'A'.repeat(1200) + '\n' + 'B'.repeat(1200);
      const chunks = splitTextChunks(longText, 1000);
      expect(chunks.length).toBeGreaterThanOrEqual(3);
      for (const c of chunks) {
        expect(c.length).toBeLessThanOrEqual(1000);
      }
    });
  });

  describe('BaseAiTool RBAC & CreateFileTool security', () => {
    const tool = new CreateFileTool();

    it('blocks execution when tool permission mode is off', async () => {
      const ctx = makeTrustedCtx();
      ctx.settings.chatbot.toolPermissions = {
        create_file: { mode: 'off', roleId: null },
      };
      const res = await tool.run({ filename: 'a.txt', content: 'hi' }, ctx);
      expect(res.ok).toBe(false);
      expect(ctx.generatedFiles).toHaveLength(0);
    });

    it('blocks non-admin when mode is admin (anti prompt-injection)', async () => {
      const ctx = makeTrustedCtx({ senderIsAdmin: false });
      ctx.settings.chatbot.toolPermissions = {
        create_file: { mode: 'admin', roleId: null },
      };
      const res = await tool.run({ filename: 'a.txt', content: 'hi' }, ctx);
      expect(res.ok).toBe(false);
    });

    it('allows member with required role when mode is role', async () => {
      const ctx = makeTrustedCtx({
        senderIsAdmin: false,
        senderRoleIds: new Set(['role-dev']),
      });
      ctx.settings.chatbot.toolPermissions = {
        create_file: { mode: 'role', roleId: 'role-dev' },
      };
      const res = await tool.run(
        { filename: '../../evil/app.ts', content: 'console.log(1);' },
        ctx,
      );
      expect(res.ok).toBe(true);
      // Path traversal must be stripped to safe basename
      expect(ctx.generatedFiles[0].filename).toBe('app.ts');
    });
  });

  describe('RAG cosineSimilarity', () => {
    it('ranks identical vectors highest and orthogonal vectors at 0', () => {
      expect(cosineSimilarity([1, 0, 0], [1, 0, 0])).toBeCloseTo(1);
      expect(cosineSimilarity([1, 0, 0], [0, 1, 0])).toBeCloseTo(0);
    });
  });
});
