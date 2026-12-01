import { basename } from 'node:path';
import { fail, ok, type ActionResult } from '../../actions/types';
import { llmChat, type LlmTool } from '../llm-client';
import { BaseAiTool, type TrustedToolContext } from './base-ai-tool';

// ============================================================================
// 1. Constants & Types — 4-Channel NES Synthesizer (44.1kHz, 16-bit Mono WAV)
// ============================================================================

export type Wave = 'pulse12' | 'pulse25' | 'pulse50' | 'triangle' | 'noise';

export interface Track {
  name: string;
  wave: Wave;
  vol: number;
  notes: string;
}

export interface Song {
  title?: string;
  bpm: number;
  tracks: Track[];
}

type Ev = {
  start: number;
  dur: number;
  midi?: number;
  drum?: 'K' | 'S' | 'H';
};

const SR = 44_100;
const LEVELS = 15; // ~4-bit amplitude quantization for authentic NES DAC crunch
const REL = 0.015; // Note release time (seconds)
const MAX_DURATION_SEC = 75; // ~6.6 MB WAV at 44.1kHz mono (well within Discord upload limit)
const MAX_EXPANDED_CHARS = 32_000;
const MAX_FILES_PER_REQUEST = 5;

// ============================================================================
// 2. Dedicated Chiptune Composer Prompt & Structured Output Schema
// ============================================================================

export const CHIPTUNE_COMPOSER_SYSTEM_PROMPT = `You are a chiptune composer. Output ONLY a JSON song for a 4-channel NES-style synthesizer.

## Format
{
  "title": string,
  "bpm": number (80-200),
  "tracks": [ { "name": string, "wave": "pulse12"|"pulse25"|"pulse50"|"triangle"|"noise", "vol": number (0.3-1), "notes": string } ]
}

## "notes" syntax (one string per track, tokens separated by spaces)
- Pitched note:  NAME:BEATS   e.g. A4:1  C#5:0.5  Bb3:2
- Rest:          R:BEATS
- Drums (noise track only): K (kick), S (snare), H (hat)   e.g. K:0.5 H:0.5 S:0.5
- Repeat a group: (tokens)xN   e.g. (A2:0.5 A2:0.5 A3:0.5 A2:0.5)x4   (no nesting)
- "|" is an optional bar separator (ignored). 1 bar = 4 beats.
- BEATS is only 0.25, 0.5, 1, 1.5, 2, 3 or 4.

## Required tracks (exactly these 4, unless Nokia ringtone mode is requested)
1. lead    - wave pulse25, melody, octave 4-6
2. harmony - wave pulse50, thirds/fifths as 8th-note arpeggios or sustained notes, octave 3-5, vol lower than lead
3. bass    - wave triangle, root notes of the chords, octave 2-3, steady 8th-note pattern
4. drums   - wave noise, only K S H R tokens

## Hard rules
- EVERY track must have EXACTLY the same total beats (sum of all durations incl. repeats). Target: the requested length in seconds * bpm / 60 beats, rounded to whole bars.
- Stay in ONE key and scale for the whole song. Use only notes of that scale (plus the chord tones).
- If a famous real melody is requested (e.g. Jingle Bells, Super Mario, Tetris, Happy Birthday), transcribe its recognizable main melody and tempo accurately in lead while keeping strict 4-beat bars.
- Pick a clear chord progression (4 chords per 4 bars) and make bass and harmony follow it.
- Lead: build a 2-bar motif, repeat it, then vary the ending (change the last 2-3 notes). Section B should be higher or more energetic than A.
- Drums: steady pattern, kick on beats 1 and 3, snare on 2 and 4, hats on off-beats. Add a small fill in the last bar.
- Mood mapping: happy -> major, fast bpm; sad/dark -> minor, slower or driving 8ths; boss fight -> minor, bpm 150+, chromatic passing notes allowed.
- Nokia ringtone mode (if asked): ONE track only, wave pulse50, short catchy 2-bar motif repeated, no drums.

## Example (A minor, 140 bpm, 8 bars = 32 beats)
{"title":"Night Run","bpm":140,"tracks":[
{"name":"lead","wave":"pulse25","vol":0.9,"notes":"A4:1 C5:1 E5:1 C5:1 | D5:1 F5:1 A5:2 | G5:1 E5:1 C5:1 E5:1 | E5:2 R:1 E5:0.5 D5:0.5 | A4:1 C5:1 E5:1 C5:1 | D5:1 F5:1 A5:2 | G5:1 E5:1 C5:1 E5:1 | A5:2 E5:1 A4:1"},
{"name":"harmony","wave":"pulse50","vol":0.5,"notes":"(C4:0.5 E4:0.5)x4 (D4:0.5 F4:0.5)x4 (E4:0.5 G4:0.5)x4 (D4:0.5 G4:0.5)x4 (C4:0.5 E4:0.5)x4 (D4:0.5 F4:0.5)x4 (E4:0.5 G4:0.5)x4 (D4:0.5 G4:0.5)x4"},
{"name":"bass","wave":"triangle","vol":0.9,"notes":"(A2:0.5 A2:0.5 A3:0.5 A2:0.5)x2 (D3:0.5 D3:0.5 D4:0.5 D3:0.5)x2 (C3:0.5 C3:0.5 C4:0.5 C3:0.5)x2 (G2:0.5 G2:0.5 G3:0.5 G2:0.5)x2 (A2:0.5 A2:0.5 A3:0.5 A2:0.5)x2 (D3:0.5 D3:0.5 D4:0.5 D3:0.5)x2 (C3:0.5 C3:0.5 C4:0.5 C3:0.5)x2 (G2:0.5 G2:0.5 G3:0.5 G2:0.5)x2"},
{"name":"drums","wave":"noise","vol":0.7,"notes":"(K:0.5 H:0.5 S:0.5 H:0.5 K:0.5 H:0.5 S:0.5 H:0.5)x8"}
]}`;

export const CHIPTUNE_RESPONSE_SCHEMA: Record<string, unknown> = {
  type: 'OBJECT',
  properties: {
    title: { type: 'STRING' },
    bpm: { type: 'NUMBER' },
    tracks: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          name: { type: 'STRING' },
          wave: {
            type: 'STRING',
            enum: ['pulse12', 'pulse25', 'pulse50', 'triangle', 'noise'],
          },
          vol: { type: 'NUMBER' },
          notes: { type: 'STRING' },
        },
        required: ['name', 'wave', 'vol', 'notes'],
      },
    },
  },
  required: ['title', 'bpm', 'tracks'],
};

// ============================================================================
// 3. Sheet Parser & Track Equalizer
// ============================================================================

const SEMI: Record<string, number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

export function noteToMidi(name: string): number | null {
  const m = /^([A-G])([#bB]?)(-?\d)$/.exec(name.trim());
  if (!m) return null;
  const acc = m[2] === '#' ? 1 : m[2] === 'b' || m[2] === 'B' ? -1 : 0;
  return 12 * (parseInt(m[3], 10) + 1) + SEMI[m[1]] + acc;
}

export function expandRepeats(s: string): string {
  let cur = s;
  let prev: string;
  let guard = 0;
  do {
    prev = cur;
    cur = cur.replace(/\(([^()]*)\)[xX](\d+)/g, (_, g: string, n: string) => {
      const count = Math.min(Math.max(1, parseInt(n, 10) || 1), 64);
      return Array(count).fill(g.trim()).join(' ');
    });
    guard++;
  } while (cur !== prev && guard < 6 && cur.length < MAX_EXPANDED_CHARS);

  return cur.slice(0, MAX_EXPANDED_CHARS).replace(/\|/g, ' ');
}

function parseDur(raw?: string): number {
  if (!raw) return 1;
  const clean = raw.replace(/[~.]+$/, '');
  if (clean.includes('/')) {
    const [num, den] = clean.split('/');
    const n = parseFloat(num);
    const d = parseFloat(den);
    return d > 0 ? n / d : NaN;
  }
  return parseFloat(clean);
}

export function parseTrack(notes: string): { events: Ev[]; beats: number } {
  const events: Ev[] = [];
  let t = 0;
  for (const tok of expandRepeats(notes).split(/\s+/).filter(Boolean)) {
    const [rawName, d] = tok.split(':');
    if (!rawName) continue;
    const dur = parseDur(d);
    if (!(dur > 0) || dur > 16) continue; // ignore malformed tokens

    const upper = rawName.toUpperCase();
    if (upper === 'K' || upper === 'S' || upper === 'H') {
      events.push({ start: t, dur, drum: upper });
    } else if (upper !== 'R' && upper !== 'REST' && upper !== '-') {
      // Preserve case of accidental 'b' while normalizing note letter A-G
      const normalizedPitch = rawName[0].toUpperCase() + rawName.slice(1);
      const midi = noteToMidi(normalizedPitch);
      if (midi !== null) events.push({ start: t, dur, midi });
    }
    t += dur;
  }
  return { events, beats: t };
}

/**
 * Trim or pad expanded token string to `targetBeats` so all tracks in a song
 * share the exact same beat length even when a fast LLM miscounts repeats.
 */
function alignTrackNotes(
  notes: string,
  trackName: string,
  wave: Wave,
  targetBeats: number,
): string {
  if (!(targetBeats > 0)) return notes;
  const tokens = expandRepeats(notes).split(/\s+/).filter(Boolean);
  const validTokens: Array<{ tok: string; dur: number }> = [];
  let sum = 0;

  for (const tok of tokens) {
    const [rawName, d] = tok.split(':');
    if (!rawName) continue;
    const dur = parseDur(d);
    if (!(dur > 0) || dur > 16) continue;
    validTokens.push({ tok: `${rawName}:${dur}`, dur });
    sum += dur;
  }

  if (validTokens.length === 0) {
    return `R:${targetBeats}`;
  }

  // Case 1: Track is longer than targetBeats -> trim cleanly at targetBeats
  if (sum > targetBeats + 0.001) {
    const out: string[] = [];
    let acc = 0;
    for (const item of validTokens) {
      if (acc >= targetBeats - 0.001) break;
      const rem = Number((targetBeats - acc).toFixed(4));
      if (item.dur <= rem + 0.001) {
        out.push(item.tok);
        acc += item.dur;
      } else {
        const [name] = item.tok.split(':');
        out.push(`${name}:${rem}`);
        acc = targetBeats;
        break;
      }
    }
    return out.join(' ');
  }

  // Case 2: Accompaniment track (bass/drums/harmony) came up way short (e.g. x4 instead of x8) -> loop groove then pad
  const isAccompaniment =
    wave === 'noise' ||
    wave === 'triangle' ||
    /^(bass|drum|drums|harmony)$/i.test(trackName);
  if (isAccompaniment && sum >= 4 && sum <= targetBeats * 0.75) {
    const repeated: string[] = [];
    let acc = 0;
    while (acc + sum <= targetBeats + 0.001) {
      for (const item of validTokens) repeated.push(item.tok);
      acc += sum;
    }
    const rem = Number((targetBeats - acc).toFixed(4));
    if (rem > 0.001) repeated.push(`R:${rem}`);
    return repeated.join(' ');
  }

  // Case 3: Pad trailing rest so total beats match targetBeats
  const diff = Number((targetBeats - sum).toFixed(4));
  if (diff > 0.001) {
    return `${validTokens.map((v) => v.tok).join(' ')} R:${diff}`;
  }

  return validTokens.map((v) => v.tok).join(' ');
}

function normalizeWave(raw: unknown): Wave | null {
  if (
    raw === 'pulse12' ||
    raw === 'pulse25' ||
    raw === 'pulse50' ||
    raw === 'triangle' ||
    raw === 'noise'
  ) {
    return raw;
  }
  // Backward-compatible aliases
  if (raw === 'pulse1') return 'pulse25';
  if (raw === 'pulse2') return 'pulse50';
  return null;
}

export function sanitizeSong(raw: any): Song {
  const bpm = Math.min(200, Math.max(60, Number(raw?.bpm) || 120));
  const title =
    typeof raw?.title === 'string' && raw.title.trim()
      ? raw.title.trim().slice(0, 80)
      : '8-Bit Chiptune';

  const rawTracks: any[] = Array.isArray(raw?.tracks) ? raw.tracks : [];
  const tracks: Track[] = rawTracks
    .slice(0, 5)
    .map((t: any, idx: number): Track | null => {
      const wave = normalizeWave(t?.wave ?? t?.instrument);
      const notesStr =
        typeof t?.notes === 'string'
          ? t.notes
          : Array.isArray(t?.notes)
            ? t.notes.map(String).join(' ')
            : '';
      if (!wave || !notesStr.trim()) return null;
      return {
        name: String(t?.name ?? t?.instrument ?? `track_${idx + 1}`),
        wave,
        vol: Math.min(1, Math.max(0.1, Number(t?.vol ?? t?.volume) || 0.7)),
        notes: notesStr.slice(0, 8000),
      };
    })
    .filter((t): t is Track => t !== null);

  if (tracks.length === 0) {
    return { title, bpm, tracks: [] };
  }

  const maxAllowedBeats = Math.max(
    4,
    Math.floor((MAX_DURATION_SEC * bpm) / 60),
  );
  const beatCounts = tracks.map((t) => parseTrack(t.notes).beats);
  const leadIdx = tracks.findIndex((t) => /^lead$/i.test(t.name));

  let targetBeats =
    leadIdx >= 0 && beatCounts[leadIdx] > 0
      ? beatCounts[leadIdx]
      : Math.max(...beatCounts);
  targetBeats = Math.min(maxAllowedBeats, Math.max(4, targetBeats));

  const alignedTracks =
    tracks.length > 1
      ? tracks.map((t) => ({
          ...t,
          notes: alignTrackNotes(t.notes, t.name, t.wave, targetBeats),
        }))
      : tracks.map((t) => ({
          ...t,
          notes:
            beatCounts[0] > maxAllowedBeats
              ? alignTrackNotes(t.notes, t.name, t.wave, maxAllowedBeats)
              : t.notes,
        }));

  return { title, bpm, tracks: alignedTracks };
}

// ============================================================================
// 4. PolyBLEP Oscillator, NES 15-bit LFSR & WAV Renderer
// ============================================================================

const DUTY: Record<string, number> = {
  pulse12: 0.125,
  pulse25: 0.25,
  pulse50: 0.5,
};

// PolyBLEP smooths square-wave discontinuities to eliminate harsh digital aliasing
function polyBlep(t: number, dt: number): number {
  if (t < dt) {
    t /= dt;
    return t + t - t * t - 1;
  }
  if (t > 1 - dt) {
    t = (t - 1) / dt;
    return t * t + t + t + 1;
  }
  return 0;
}

function pulse(phase: number, dt: number, duty: number): number {
  let v = phase < duty ? 1 : -1;
  v += polyBlep(phase, dt);
  v -= polyBlep((phase + 1 - duty) % 1, dt);
  return v;
}

const tri = (p: number) => 4 * Math.abs(p - 0.5) - 1;
const quant = (v: number) => Math.round(v * LEVELS) / LEVELS;

// Authentic NES 15-bit LFSR (short=true -> metallic hi-hat mode)
class Lfsr {
  private s = 1;
  constructor(private readonly short = false) {}
  next(): number {
    const fb = (this.s & 1) ^ ((this.s >> (this.short ? 6 : 1)) & 1);
    this.s = (this.s >> 1) | (fb << 14);
    return this.s & 1 ? -1 : 1;
  }
}

function renderTone(ev: Ev, tr: Track, spb: number, out: Float32Array): void {
  if (tr.wave === 'noise' || ev.midi === undefined) return;
  const start = Math.floor(ev.start * spb * SR);
  const durS = ev.dur * spb;
  const gate = Math.max(0.02, durS * 0.92); // Crisp articulation between notes
  const total = Math.floor((gate + REL) * SR);
  const base = 440 * 2 ** ((ev.midi - 69) / 12);
  const isPulse = tr.wave !== 'triangle';
  const sustain = isPulse ? 0.6 : 1; // Plucky pulse, steady NES triangle bass
  const vibrato = isPulse && durS > 0.3;
  let phase = 0;

  for (let i = 0; i < total; i++) {
    const idx = start + i;
    if (idx >= out.length) break;
    const t = i / SR;
    const f =
      vibrato && t > 0.12
        ? base * (1 + 0.006 * Math.sin(2 * Math.PI * 6 * t))
        : base;
    const dt = f / SR;
    phase = (phase + dt) % 1;
    const raw = isPulse ? pulse(phase, dt, DUTY[tr.wave]) : tri(phase);
    const att = Math.min(1, t / 0.003);
    const dec = sustain + (1 - sustain) * Math.exp(-t / 0.12);
    const rel = t > gate ? Math.max(0, 1 - (t - gate) / REL) : 1;
    out[idx] += quant(raw * att * dec * rel) * tr.vol * 0.22;
  }
}

function renderDrum(ev: Ev, tr: Track, spb: number, out: Float32Array): void {
  const start = Math.floor(ev.start * spb * SR);
  const len = Math.floor(
    (ev.drum === 'H' ? 0.05 : ev.drum === 'S' ? 0.14 : 0.16) * SR,
  );
  const lf = new Lfsr(ev.drum === 'H');
  let phase = 0;
  let acc = 0;
  let bit = 1;
  let prev = 0;

  for (let i = 0; i < len; i++) {
    const idx = start + i;
    if (idx >= out.length) break;
    const t = i / SR;
    let v = 0;
    if (ev.drum === 'K') {
      // Kick: pitch-swept triangle punch
      phase = (phase + (45 + 120 * Math.exp(-t / 0.03)) / SR) % 1;
      v = tri(phase) * Math.exp(-t / 0.05);
    } else if (ev.drum === 'S') {
      // Snare: mid-rate LFSR burst
      acc += 12000 / SR;
      while (acc >= 1) {
        acc -= 1;
        bit = lf.next();
      }
      v = bit * 0.8 * Math.exp(-t / 0.04);
    } else {
      // Hi-hat: short-mode metallic LFSR + simple 1-pole highpass
      const n = lf.next();
      v = (n - prev) * 0.35 * Math.exp(-t / 0.012);
      prev = n;
    }
    out[idx] += quant(v) * tr.vol * 0.25;
  }
}

export function renderSong(song: Song): { wav: Buffer; durationSec: number } {
  const spb = 60 / song.bpm;
  const parsed = song.tracks.map((t) => ({ t, ...parseTrack(t.notes) }));
  const totalBeats = Math.max(0, ...parsed.map((p) => p.beats));
  const durationSec = Math.max(0.5, totalBeats * spb + 0.4);
  const out = new Float32Array(Math.ceil(durationSec * SR));

  for (const { t, events } of parsed) {
    for (const ev of events) {
      if (ev.drum) renderDrum(ev, t, spb, out);
      else renderTone(ev, t, spb, out);
    }
  }

  let peak = 0;
  for (let i = 0; i < out.length; i++) {
    const a = Math.abs(out[i]);
    if (a > peak) peak = a;
  }
  const gain = peak > 0 ? 0.9 / peak : 1; // Normalize cleanly to -0.9dBFS without clipping

  const buf = Buffer.alloc(44 + out.length * 2);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + out.length * 2, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(out.length * 2, 40);

  for (let i = 0; i < out.length; i++) {
    const sample = Math.max(-1, Math.min(1, out[i] * gain));
    buf.writeInt16LE(Math.round(sample * 32767), 44 + i * 2);
  }

  return { wav: buf, durationSec };
}

function extractJsonObject(text: string): any {
  const trimmed = text.trim();
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(unfenced);
  } catch {
    const start = unfenced.indexOf('{');
    const end = unfenced.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(unfenced.slice(start, end + 1));
    }
    throw new Error('Composer LLM did not return valid JSON.');
  }
}

// ============================================================================
// 5. AI Tool Wrapper — Dedicated Sub-Composer + Direct Score Support
// ============================================================================

interface GenerateChiptuneArgs {
  prompt: string;
  durationSec: number;
  mood: string;
  filename?: string;
  directSong?: Song;
}

export class GenerateChiptuneTool extends BaseAiTool<
  GenerateChiptuneArgs,
  {
    title: string;
    filename: string;
    bpm: number;
    durationSec: number;
    trackCount: number;
    bytes: number;
  }
> {
  readonly id = 'generate_chiptune';
  readonly risky = false;
  readonly isHeavy = true;

  readonly schema: LlmTool = {
    name: 'generate_chiptune',
    description:
      'Compose and synthesize an authentic 4-channel 8-bit NES chiptune song (.wav, 44.1kHz PolyBLEP) attached directly in Discord. ' +
      'Simply pass a musical `prompt`, target `duration_sec` (e.g. 20–45), and `mood` — a dedicated Chiptune Composer engine will write the full 4-track score (lead, harmony, triangle bass, noise drums) and render the audio!',
    parameters: {
      type: 'object',
      properties: {
        prompt: {
          type: 'string',
          description:
            'What song or style to compose in English (e.g. "Jingle Bells cheerful Christmas melody", "Super Mario upbeat platformer theme", "Dark boss fight in E minor", or transcribe main notes/key/BPM if reading from an attached sheet music image).',
        },
        duration_sec: {
          type: 'integer',
          description:
            'Target song duration in seconds (10–60, default 24). Use 24–40 for full songs, 8–12 for short jingles/Nokia ringtones.',
          minimum: 8,
          maximum: 60,
        },
        mood: {
          type: 'string',
          description:
            'Musical mood: "happy", "chill", "sad", "dark", "boss fight", "christmas", or "nokia" (1-track Nokia ringtone mode).',
        },
        filename: {
          type: 'string',
          description:
            'Optional output filename ending in .wav (e.g. "jingle_bells_8bit.wav").',
        },
      },
      required: ['prompt'],
    },
  };

  protected parseArgs(raw: Record<string, unknown>): GenerateChiptuneArgs {
    const prompt =
      typeof raw.prompt === 'string' && raw.prompt.trim()
        ? raw.prompt.trim()
        : typeof raw.title === 'string' && raw.title.trim()
          ? raw.title.trim()
          : 'Upbeat retro 8-bit adventure theme';

    const durationSec = Math.min(
      60,
      Math.max(8, Number(raw.duration_sec ?? raw.durationSec) || 24),
    );
    const mood =
      typeof raw.mood === 'string' && raw.mood.trim()
        ? raw.mood.trim()
        : 'happy';
    const filename =
      typeof raw.filename === 'string' && raw.filename.trim()
        ? raw.filename.trim()
        : undefined;

    // Allow direct score injection for deterministic unit tests or power callers
    const directSong =
      Array.isArray(raw.tracks) && raw.tracks.length > 0
        ? sanitizeSong(raw)
        : undefined;

    return { prompt, durationSec, mood, filename, directSong };
  }

  protected async execute(
    args: GenerateChiptuneArgs,
    ctx: TrustedToolContext,
  ): Promise<
    ActionResult<{
      title: string;
      filename: string;
      bpm: number;
      durationSec: number;
      trackCount: number;
      bytes: number;
    }>
  > {
    if (ctx.generatedFiles.length >= MAX_FILES_PER_REQUEST) {
      return fail(
        `Maximum of ${MAX_FILES_PER_REQUEST} files per response reached.`,
      );
    }

    let song = args.directSong;

    if (!song || song.tracks.length === 0) {
      const chatbot = ctx.settings.chatbot;
      const provider = chatbot?.provider ?? 'gemini';
      const userPrompt = `Compose: ${args.prompt}. Length: ${args.durationSec}s. Mood: ${args.mood}.`;

      const res = await llmChat(
        provider,
        [
          { role: 'system', content: CHIPTUNE_COMPOSER_SYSTEM_PROMPT },
          { role: 'user', content: userPrompt },
        ],
        [],
        {
          apiKey: chatbot?.apiKey,
          baseUrl: chatbot?.baseUrl,
          model: chatbot?.model,
          temperature: 0.8,
          responseMimeType: 'application/json',
          responseSchema: CHIPTUNE_RESPONSE_SCHEMA,
        },
      );

      if (!res.text) {
        return fail('Chiptune composer returned an empty score.');
      }

      const rawJson = extractJsonObject(res.text);
      song = sanitizeSong(rawJson);
    }

    if (!song.tracks.length) {
      return fail('Composed song had no valid tracks to render.');
    }

    const title = song.title || '8-Bit Chiptune';
    const rawFilename =
      args.filename ||
      `${title.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.wav`;
    const cleanBase = basename(rawFilename)
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .replace(/\.(wav|mp3|ogg)$/i, '')
      .slice(0, 60);
    const filename = `${cleanBase || 'chiptune'}.wav`;

    const { wav, durationSec } = renderSong(song);

    ctx.generatedFiles.push({
      filename,
      content: wav.toString('base64'),
      encoding: 'base64',
      mimeType: 'audio/wav',
      description: `${title} (${song.bpm} BPM, ${song.tracks.length} tracks)`,
    });

    return ok(
      `Synthesized 8-bit NES chiptune \`${filename}\` ("${title}", ${song.bpm} BPM, ${song.tracks.length} tracks, ${durationSec.toFixed(1)}s, ${Math.round(wav.length / 1024)}KB). The playable WAV file will be attached to your reply.`,
      {
        title,
        filename,
        bpm: song.bpm,
        durationSec: Number(durationSec.toFixed(2)),
        trackCount: song.tracks.length,
        bytes: wav.length,
      },
    );
  }
}
