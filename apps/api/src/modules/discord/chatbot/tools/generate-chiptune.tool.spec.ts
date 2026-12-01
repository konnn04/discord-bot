import {
  expandRepeats,
  noteToMidi,
  parseTrack,
  renderSong,
  sanitizeSong,
  GenerateChiptuneTool,
} from './generate-chiptune.tool';
import * as llmClient from '../llm-client';

const NIGHT_RUN_EXAMPLE = {
  title: 'Night Run',
  bpm: 140,
  tracks: [
    {
      name: 'lead',
      wave: 'pulse25',
      vol: 0.9,
      notes:
        'A4:1 C5:1 E5:1 C5:1 | D5:1 F5:1 A5:2 | G5:1 E5:1 C5:1 E5:1 | E5:2 R:1 E5:0.5 D5:0.5 | A4:1 C5:1 E5:1 C5:1 | D5:1 F5:1 A5:2 | G5:1 E5:1 C5:1 E5:1 | A5:2 E5:1 A4:1',
    },
    {
      name: 'harmony',
      wave: 'pulse50',
      vol: 0.5,
      notes:
        '(C4:0.5 E4:0.5)x4 (D4:0.5 F4:0.5)x4 (E4:0.5 G4:0.5)x4 (D4:0.5 G4:0.5)x4 (C4:0.5 E4:0.5)x4 (D4:0.5 F4:0.5)x4 (E4:0.5 G4:0.5)x4 (D4:0.5 G4:0.5)x4',
    },
    {
      name: 'bass',
      wave: 'triangle',
      vol: 0.9,
      notes:
        '(A2:0.5 A2:0.5 A3:0.5 A2:0.5)x2 (D3:0.5 D3:0.5 D4:0.5 D3:0.5)x2 (C3:0.5 C3:0.5 C4:0.5 C3:0.5)x2 (G2:0.5 G2:0.5 G3:0.5 G2:0.5)x2 (A2:0.5 A2:0.5 A3:0.5 A2:0.5)x2 (D3:0.5 D3:0.5 D4:0.5 D3:0.5)x2 (C3:0.5 C3:0.5 C4:0.5 C3:0.5)x2 (G2:0.5 G2:0.5 G3:0.5 G2:0.5)x2',
    },
    {
      name: 'drums',
      wave: 'noise',
      vol: 0.7,
      notes: '(K:0.5 H:0.5 S:0.5 H:0.5 K:0.5 H:0.5 S:0.5 H:0.5)x8',
    },
  ],
};

describe('generate-chiptune.tool (PolyBLEP NES Synth + Sub-Composer)', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('parses pitches, repeats (tokens)xN, and bar separators cleanly', () => {
    expect(noteToMidi('A4')).toBe(69);
    expect(noteToMidi('C#5')).toBe(73);
    expect(noteToMidi('Bb3')).toBe(58);

    const expanded = expandRepeats('(A2:0.5 A3:0.5)x4 | R:2');
    const parsed = parseTrack(expanded);
    expect(parsed.beats).toBe(6);
    expect(parsed.events).toHaveLength(8);
  });

  it('renders the handwritten 4-track "Night Run" score to normalized 44.1kHz WAV', () => {
    const song = sanitizeSong(NIGHT_RUN_EXAMPLE);
    expect(song.tracks).toHaveLength(4);
    for (const tr of song.tracks) {
      expect(parseTrack(tr.notes).beats).toBe(32);
    }

    const { wav, durationSec } = renderSong(song);
    expect(wav.toString('ascii', 0, 4)).toBe('RIFF');
    expect(wav.toString('ascii', 8, 12)).toBe('WAVE');
    expect(wav.readUInt32LE(24)).toBe(44_100);
    // 32 beats at 140 BPM = 13.71s + 0.4s tail ≈ 14.11s
    expect(durationSec).toBeCloseTo(32 * (60 / 140) + 0.4, 1);

    // Peak should be normalized near 0.9 * 32767 without clipping
    let maxSample = 0;
    const sampleCount = (wav.length - 44) / 2;
    for (let i = 0; i < sampleCount; i++) {
      maxSample = Math.max(maxSample, Math.abs(wav.readInt16LE(44 + i * 2)));
    }
    expect(maxSample).toBeGreaterThan(28_000);
    expect(maxSample).toBeLessThanOrEqual(30_000);
  });

  it('equalizes mismatched track beat lengths from LLM output in sanitizeSong', () => {
    const uneven = sanitizeSong({
      title: 'Uneven Test',
      bpm: 120,
      tracks: [
        {
          name: 'lead',
          wave: 'pulse25',
          vol: 0.9,
          notes: '(C5:1 E5:1 G5:1 C6:1)x4',
        }, // 16 beats
        { name: 'harmony', wave: 'pulse50', vol: 0.5, notes: '(E4:1 G4:1)x7' }, // 14 beats -> pad R:2
        {
          name: 'drums',
          wave: 'noise',
          vol: 0.7,
          notes: '(K:0.5 H:0.5 S:0.5 H:0.5)x4',
        }, // 8 beats -> looped to 16
        { name: 'bass', wave: 'triangle', vol: 0.9, notes: '(C3:1 G2:1)x16' }, // 32 beats -> trimmed to 16
      ],
    });

    for (const tr of uneven.tracks) {
      expect(parseTrack(tr.notes).beats).toBe(16);
    }
  });

  it('invokes the dedicated Chiptune Composer LLM with JSON schema and temperature 0.8', async () => {
    const spy = jest.spyOn(llmClient, 'llmChat').mockResolvedValue({
      text: JSON.stringify(NIGHT_RUN_EXAMPLE),
      toolCalls: [],
    });

    const tool = new GenerateChiptuneTool();
    const generatedFiles: any[] = [];
    const ctx: any = {
      senderIsAdmin: true,
      senderRoleIds: new Set(),
      settings: {
        chatbot: {
          provider: 'gemini',
          toolPermissions: { generate_chiptune: { mode: 'everyone' } },
        },
      },
      generatedFiles,
    };

    const res = await tool.run(
      { prompt: 'Cyberpunk night run', duration_sec: 20, mood: 'dark' },
      ctx,
    );

    expect(res.ok).toBe(true);
    expect(spy).toHaveBeenCalledTimes(1);
    const callOpts = spy.mock.calls[0][3];
    expect(callOpts?.temperature).toBe(0.8);
    expect(callOpts?.responseMimeType).toBe('application/json');
    expect(callOpts?.responseSchema).toBeDefined();
    expect(generatedFiles).toHaveLength(1);
    expect(generatedFiles[0].filename).toBe('night_run.wav');
  });
});
