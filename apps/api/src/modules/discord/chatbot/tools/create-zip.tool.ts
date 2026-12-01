import { basename } from 'node:path';
import { deflateRawSync } from 'node:zlib';
import { fail, ok, type ActionResult } from '../../actions/types';
import type { LlmTool } from '../llm/llm.types';
import { BaseAiTool, type TrustedToolContext } from './base-ai-tool';

export interface ZipEntryInput {
  path: string;
  data: Buffer;
}

interface CreateZipArgs {
  archiveName: string;
  files: Array<{ path: string; content: string }>;
  includeGenerated: boolean;
  generatedDir: string;
}

const MAX_FILES_IN_ZIP = 30;
const MAX_TOTAL_BYTES = 8 * 1024 * 1024; // 8 MB uncompressed cap (Discord 10MB limit)

// Precomputed IEEE 802.3 CRC-32 lookup table
const CRC32_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC32_TABLE[i] = c >>> 0;
}

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC32_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

/** Sanitizes a relative archive path while preserving safe subdirectories (e.g. `js/game.js`). */
export function sanitizeArchivePath(rawPath: string): string {
  const normalized = rawPath
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .trim();

  const segments = normalized
    .split('/')
    .map((seg) => seg.trim())
    .filter((seg) => seg && seg !== '.' && seg !== '..')
    .map((seg) => seg.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 64));

  return segments.slice(0, 6).join('/');
}

/**
 * Pure-TypeScript PKZIP builder using Node's built-in `deflateRawSync`.
 * Zero external dependencies, compatible with every OS archive extractor.
 */
export function buildZipBuffer(entries: ZipEntryInput[]): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.path, 'utf8');
    const uncompressed = entry.data;
    const checksum = crc32(uncompressed);
    const compressed = deflateRawSync(uncompressed, { level: 6 });

    // Use STORE (0) if DEFLATE didn't shrink (e.g. PNG/WAV)
    const useDeflate = compressed.length < uncompressed.length;
    const method = useDeflate ? 8 : 0;
    const payload = useDeflate ? compressed : uncompressed;

    // Local File Header (30 bytes + name)
    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0); // signature
    lfh.writeUInt16LE(20, 4); // version needed
    lfh.writeUInt16LE(0x0800, 6); // UTF-8 flag
    lfh.writeUInt16LE(method, 8);
    lfh.writeUInt16LE(0, 10); // mod time
    lfh.writeUInt16LE(0, 12); // mod date
    lfh.writeUInt32LE(checksum, 14);
    lfh.writeUInt32LE(payload.length, 18);
    lfh.writeUInt32LE(uncompressed.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    lfh.writeUInt16LE(0, 28); // extra len

    localParts.push(lfh, nameBuf, payload);

    // Central Directory File Header (46 bytes + name)
    const cdfh = Buffer.alloc(46);
    cdfh.writeUInt32LE(0x02014b50, 0); // signature
    cdfh.writeUInt16LE(20, 4); // version made by
    cdfh.writeUInt16LE(20, 6); // version needed
    cdfh.writeUInt16LE(0x0800, 8); // UTF-8 flag
    cdfh.writeUInt16LE(method, 10);
    cdfh.writeUInt16LE(0, 12);
    cdfh.writeUInt16LE(0, 14);
    cdfh.writeUInt32LE(checksum, 16);
    cdfh.writeUInt32LE(payload.length, 20);
    cdfh.writeUInt32LE(uncompressed.length, 24);
    cdfh.writeUInt16LE(nameBuf.length, 28);
    cdfh.writeUInt16LE(0, 30); // extra len
    cdfh.writeUInt16LE(0, 32); // comment len
    cdfh.writeUInt16LE(0, 34); // disk start
    cdfh.writeUInt16LE(0, 36); // internal attrs
    cdfh.writeUInt32LE(0, 38); // external attrs
    cdfh.writeUInt32LE(offset, 42); // relative offset

    centralParts.push(cdfh, nameBuf);
    offset += lfh.length + nameBuf.length + payload.length;
  }

  const centralDirSize = centralParts.reduce((s, b) => s + b.length, 0);

  // End of Central Directory Record (22 bytes)
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDirSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, ...centralParts, eocd]);
}

/**
 * Bundles multiple code files/folders AND any previously generated assets
 * (e.g. .wav chiptune from `generate_chiptune`, .png from `draw_svg`/`generate_image`)
 * into a single downloadable `.zip` archive.
 */
export class CreateZipTool extends BaseAiTool<
  CreateZipArgs,
  { filename: string; fileCount: number; bytes: number; paths: string[] }
> {
  readonly id = 'create_zip';
  readonly risky = false;
  readonly isHeavy = true;

  readonly schema: LlmTool = {
    name: 'create_zip',
    description:
      'Bundle multiple files and nested folders (e.g. a mini-game with index.html, css/style.css, js/game.js) into a single .zip archive attached to Discord. Set include_generated=true to automatically pack any audio (.wav) or images (.png) already created in earlier tool calls of this turn into the zip!',
    parameters: {
      type: 'object',
      properties: {
        archive_name: {
          type: 'string',
          description: 'Name of the zip archive (e.g. "snake-game.zip").',
        },
        files: {
          type: 'array',
          description: 'Text/code files to include inside the zip archive.',
          items: {
            type: 'object',
            properties: {
              path: {
                type: 'string',
                description:
                  'Relative file path inside the zip (e.g. "index.html", "css/style.css", "js/main.js").',
              },
              content: {
                type: 'string',
                description: 'Full UTF-8 content of the file.',
              },
            },
            required: ['path', 'content'],
          },
        },
        include_generated: {
          type: 'boolean',
          description:
            'If true (default), automatically moves any files/audio/images created earlier in this turn into this zip archive.',
        },
        generated_dir: {
          type: 'string',
          description:
            'Optional subfolder inside the zip where previously generated assets will be placed (e.g. "assets"). Leave empty for archive root.',
        },
      },
      required: ['archive_name'],
    },
  };

  protected parseArgs(raw: Record<string, unknown>): CreateZipArgs {
    const rawArchive =
      typeof raw.archive_name === 'string' && raw.archive_name.trim()
        ? raw.archive_name.trim()
        : 'bundle.zip';
    const cleanBase = basename(rawArchive)
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .replace(/\.zip$/i, '')
      .slice(0, 60);
    const archiveName = `${cleanBase || 'bundle'}.zip`;

    const rawFiles = Array.isArray(raw.files) ? raw.files : [];
    const files = rawFiles
      .filter((f): f is Record<string, unknown> => Boolean(f && typeof f === 'object'))
      .slice(0, MAX_FILES_IN_ZIP)
      .map((f) => ({
        path: typeof f.path === 'string' ? f.path : '',
        content: typeof f.content === 'string' ? f.content : '',
      }))
      .filter((f) => f.path.trim().length > 0);

    const includeGenerated = raw.include_generated !== false;
    const generatedDir =
      typeof raw.generated_dir === 'string'
        ? sanitizeArchivePath(raw.generated_dir)
        : '';

    return { archiveName, files, includeGenerated, generatedDir };
  }

  protected async execute(
    args: CreateZipArgs,
    ctx: TrustedToolContext,
  ): Promise<
    ActionResult<{
      filename: string;
      fileCount: number;
      bytes: number;
      paths: string[];
    }>
  > {
    const entryMap = new Map<string, Buffer>();
    let totalBytes = 0;

    // 1. Add explicitly provided code/text files
    for (const f of args.files) {
      const safePath = sanitizeArchivePath(f.path);
      if (!safePath) continue;
      const buf = Buffer.from(f.content, 'utf8');
      totalBytes += buf.length;
      if (totalBytes > MAX_TOTAL_BYTES) {
        return fail('Total uncompressed size exceeds the 8MB limit.');
      }
      entryMap.set(safePath, buf);
    }

    // 2. Optionally absorb files already generated in this turn (audio, images, etc.)
    if (args.includeGenerated && ctx.generatedFiles.length > 0) {
      for (const gen of ctx.generatedFiles) {
        const targetPath = sanitizeArchivePath(
          args.generatedDir
            ? `${args.generatedDir}/${gen.filename}`
            : gen.filename,
        );
        if (!targetPath) continue;
        const buf =
          gen.encoding === 'base64'
            ? Buffer.from(gen.content, 'base64')
            : Buffer.from(gen.content, 'utf8');
        totalBytes += buf.length;
        if (totalBytes > MAX_TOTAL_BYTES) {
          return fail('Total uncompressed size exceeds the 8MB limit.');
        }
        entryMap.set(targetPath, buf);
      }
      // Clear loose generatedFiles so Discord receives one clean .zip
      ctx.generatedFiles.length = 0;
    }

    if (entryMap.size === 0) {
      return fail('No valid files to include in the zip archive.');
    }

    const entries: ZipEntryInput[] = [...entryMap.entries()].map(
      ([path, data]) => ({ path, data }),
    );
    const zipBuffer = buildZipBuffer(entries);

    ctx.generatedFiles.push({
      filename: args.archiveName,
      content: zipBuffer.toString('base64'),
      encoding: 'base64',
      mimeType: 'application/zip',
      description: `ZIP archive containing ${entries.length} file(s)`,
    });

    const paths = entries.map((e) => e.path);
    return ok(
      `Created ZIP archive \`${args.archiveName}\` (${entries.length} files, ${Math.round(zipBuffer.length / 1024)}KB): ${paths.join(', ')}. It will be attached to the follow-up message.`,
      {
        filename: args.archiveName,
        fileCount: entries.length,
        bytes: zipBuffer.length,
        paths,
      },
    );
  }
}
