import { createDefaultGuildSettings } from 'shared/src/types/settings.types';
import { cosineSimilarity } from './embedding.service';
import { parseAiResponsePayload, splitTextChunks } from './response-dispatcher';
import { CreateFileTool } from './tools/create-file.tool';
import { DrawSvgTool, sanitizeSvgMarkup } from './tools/draw-svg.tool';
import { GenerateChiptuneTool } from './tools/generate-chiptune.tool';
import { CreateZipTool, sanitizeArchivePath } from './tools/create-zip.tool';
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

    it('repairs JS string concatenation & trailing commas in LLM JSON without dumping raw JSON', () => {
      const broken = `{
        "reply": [
          {
            "type": "text",
            "content": "À, " + ""giữa 1 vạn người"" + " chính là bài hát nằm trong album **CITO!**"
          }
        ],
        "actions": [
          {
            "type": "tool_button",
            "label": "Phát Giữa Một Vạn Người",
            "tool": "play_music",
            "args": { "query": "Phùng Khánh Linh - Giữa Một Vạn Người" },
          }
        ],
      }`;

      const parsed = parseAiResponsePayload(broken);
      expect(parsed.reply).toHaveLength(1);
      expect(parsed.reply[0].type).toBe('text');
      if (parsed.reply[0].type === 'text') {
        expect(parsed.reply[0].content).toContain('giữa 1 vạn người');
        expect(parsed.reply[0].content).not.toContain('"reply"');
      }
      expect(parsed.actions).toHaveLength(1);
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

  describe('DrawSvgTool (SVG -> PNG rendering & security)', () => {
    it('strips scripts and external hrefs while rendering a valid PNG buffer', async () => {
      const dirty = `<svg viewBox="0 0 200 100"><script>alert(1)</script><rect width="200" height="100" fill="#5865F2"/><image href="http://169.254.169.254/latest"/><text x="20" y="60" fill="#fff">FoxyBot</text></svg>`;
      const clean = sanitizeSvgMarkup(dirty);
      expect(clean).not.toContain('<script>');
      expect(clean).not.toContain('169.254.169.254');
      expect(clean).toContain('xmlns="http://www.w3.org/2000/svg"');

      const tool = new DrawSvgTool();
      const ctx = makeTrustedCtx();
      ctx.settings.chatbot.toolPermissions = {
        draw_svg: { mode: 'everyone', roleId: null },
      };
      const res = await tool.run(
        { svg: dirty, width: 400, height: 200, filename: 'chart.svg' },
        ctx,
      );
      expect(res.ok).toBe(true);
      expect(ctx.generatedFiles).toHaveLength(1);
      expect(ctx.generatedFiles[0].filename).toBe('chart.png');
      expect(ctx.generatedFiles[0].encoding).toBe('base64');
      const buf = Buffer.from(ctx.generatedFiles[0].content, 'base64');
      // Verify PNG magic header bytes: 89 50 4E 47
      expect(buf.subarray(0, 4).toString('hex')).toBe('89504e47');
    });
  });

  describe('GenerateChiptuneTool (multi-track 8-bit WAV synthesis)', () => {
    it('synthesizes a valid multi-track RIFF/WAVE file from pulse + triangle + noise tracks', async () => {
      const tool = new GenerateChiptuneTool();
      const ctx = makeTrustedCtx();
      ctx.settings.chatbot.toolPermissions = {
        generate_chiptune: { mode: 'everyone', roleId: null },
      };

      const res = await tool.run(
        {
          title: 'Mario Intro',
          bpm: 200,
          filename: 'mario.wav',
          tracks: [
            {
              instrument: 'pulse1',
              volume: 0.7,
              notes: ['E5:0.5', 'E5:0.5', 'R:0.5', 'E5:0.5', 'R:0.5', 'C5:0.5', 'E5:1', 'G5:1'],
            },
            {
              instrument: 'triangle',
              volume: 0.8,
              notes: ['D3:0.5', 'D3:0.5', 'R:0.5', 'D3:0.5', 'R:0.5', 'D3:0.5', 'D3:1', 'G2:1'],
            },
            {
              instrument: 'noise',
              volume: 0.4,
              notes: ['K:1', 'H:0.5', 'S:1', 'H:0.5', 'K:1', 'S:1'],
            },
          ],
        },
        ctx,
      );

      expect(res.ok).toBe(true);
      expect(ctx.generatedFiles).toHaveLength(1);
      expect(ctx.generatedFiles[0].filename).toBe('mario.wav');
      const wav = Buffer.from(ctx.generatedFiles[0].content, 'base64');
      expect(wav.subarray(0, 4).toString('ascii')).toBe('RIFF');
      expect(wav.subarray(8, 12).toString('ascii')).toBe('WAVE');
      expect(wav.length).toBeGreaterThan(44_100); // > 0.5s of 16-bit PCM audio
    });
  });

  describe('CreateZipTool (multi-file archive & asset bundling)', () => {
    it('packs nested folders + previously generated assets into a valid PKZIP buffer', async () => {
      expect(sanitizeArchivePath('../../etc/passwd')).toBe('etc/passwd');
      expect(sanitizeArchivePath('js/game.js')).toBe('js/game.js');

      const ctx = makeTrustedCtx();
      ctx.settings.chatbot.toolPermissions = {
        create_zip: { mode: 'everyone', roleId: null },
      };
      // Simulate an audio file generated in Round 1
      ctx.generatedFiles.push({
        filename: 'bgm.wav',
        content: Buffer.from('RIFF_FAKE_WAV').toString('base64'),
        encoding: 'base64',
        mimeType: 'audio/wav',
      });

      const tool = new CreateZipTool();
      const res = await tool.run(
        {
          archive_name: 'mini-game.zip',
          include_generated: true,
          generated_dir: 'assets',
          files: [
            { path: 'index.html', content: '<h1>Game</h1>' },
            { path: 'js/game.js', content: 'console.log("play");' },
          ],
        },
        ctx,
      );

      expect(res.ok).toBe(true);
      expect(res.data?.fileCount).toBe(3);
      expect(res.data?.paths).toEqual([
        'index.html',
        'js/game.js',
        'assets/bgm.wav',
      ]);
      // Loose bgm.wav should be replaced by single zip
      expect(ctx.generatedFiles).toHaveLength(1);
      expect(ctx.generatedFiles[0].filename).toBe('mini-game.zip');

      const zipBuf = Buffer.from(ctx.generatedFiles[0].content, 'base64');
      // Verify PKZIP local file header magic: 50 4B 03 04
      expect(zipBuf.subarray(0, 4).toString('hex')).toBe('504b0304');
      // Verify EOCD magic near end: 50 4B 05 06
      expect(zipBuf.includes(Buffer.from([0x50, 0x4b, 0x05, 0x06]))).toBe(true);
    });
  });

  describe('RAG cosineSimilarity', () => {
    it('ranks identical vectors highest and orthogonal vectors at 0', () => {
      expect(cosineSimilarity([1, 0, 0], [1, 0, 0])).toBeCloseTo(1);
      expect(cosineSimilarity([1, 0, 0], [0, 1, 0])).toBeCloseTo(0);
    });
  });
});
