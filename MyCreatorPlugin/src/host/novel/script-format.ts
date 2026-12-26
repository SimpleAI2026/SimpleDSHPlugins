import type { ScriptBookProfile, ScriptFormatKind } from '../../shared/novel-script.ts';
import { normalizeText } from './store.ts';

export interface RepetitionLine {
  lineNumber: number;
  startOffset: number;
  text: string;
}

export interface ScriptAnalysis {
  format: ScriptFormatKind;
  sceneCount: number;
  actionBeats: number;
  speechZhUnits: number;
  speechEnWords: number;
  songZhUnits: number;
  songEnWords: number;
  screenChars: number;
  sfxCount: number;
  hasEndMarker: boolean;
  repetitionLines: RepetitionLine[];
}

export interface ScriptDurationEstimate {
  estMinSeconds: number;
  estMaxSeconds: number;
  midpointSeconds: number;
  targetMinSeconds: number;
  targetMaxSeconds: number;
}

export const END_MARKER_RE = /^(?:[（(](?:本集完|本集结束|本集完待续)[)）]|（剧终）|\(剧终\)|（全剧终）|\(全剧终\)|END OF EPISODE\.?|FADE OUT\.?|THE END|淡出[。.]?|> 剧终 <)$/iu;

const SCENE_HEADING_FALLBACK_RE = /^(?:INT\.|EXT\.|INT\.\/EXT\.|I\/E)\s+.+|^(?:内景|外景)\s*[·｜]/iu;
const HW_SCENE_HEADING_RE = /^(?:INT\.|EXT\.|INT\.\/EXT\.|I\/E)\s+.*$|^(?:内景|外景)\s*[·｜].*$/iu;
const BRACKET_TAG_RE = /^\[([^\]\n]{1,8})\]\s*(.*)$/u;
const SONG_LINE_RE = /^♪\s*(.*)$/u;
const ACTION_LINE_RE = /^△\s*(.*)$/u;
const INFO_LINE_RE = /^(?:人物|目标时长|预计时长|本集时长|类型|题材|画幅|剧情梗概|本集梗概|场景)\s*[：:]/u;
const STAGE_DIRECTION_RE = /^(?:\([^()\n]+\)|（[^（）\n]+）)$/u;
const DIALOGUE_LINE_RE = /^([^\s#△♪（）()：:[\]【】]{1,16})(?:[（(][^（）()\n]*[)）])?\s*[：:]\s*(.+)$/u;
const HW_CUE_RE = /^\*\*([^*\n]{1,40})\*\*\s*(\^)?$/u;
const HW_TRANSITION_RE = /^(?:FADE IN:|淡入：|CUT TO:|切至：|[A-Z ]+TO:)$/u;

function stripInlineParens(value: string): string {
  return value.replace(/（[^（）]*）/gu, '').replace(/\([^()]*\)/gu, '');
}

function countZhUnits(value: string): number {
  return (value.match(/[\p{Script=Han}\p{Number}]/gu) ?? []).length;
}

function countEnWords(value: string): number {
  return (value.match(/[A-Za-z]+(?:'[A-Za-z]+)?/gu) ?? []).length;
}

function countScreenChars(value: string): number {
  return value.replace(/[\s\p{P}\p{S}]/gu, '').length;
}

function speechParts(raw: string): { zh: number; en: number } {
  const clean = stripInlineParens(raw);
  return { zh: countZhUnits(clean), en: countEnWords(clean) };
}

function dialogueBody(value: string): string {
  const match = DIALOGUE_LINE_RE.exec(value.trim());
  return match?.[2] ?? value;
}

function stripCommentsPreserveOffsets(text: string): string {
  return normalizeText(text).replace(/<!--[\s\S]*?-->/gu, (block) => block.replace(/[^\n]/g, ' '));
}

interface RawLine {
  text: string;
  trimmed: string;
  lineNumber: number;
  startOffset: number;
}

function toLines(normalized: string): RawLine[] {
  const lines: RawLine[] = [];
  let offset = 0;
  const parts = normalized.split('\n');
  parts.forEach((text, index) => {
    lines.push({ text, trimmed: text.trim(), lineNumber: index + 1, startOffset: offset });
    offset += text.length + 1;
  });
  return lines;
}

function pushRepetitionLine(out: ScriptAnalysis, line: RawLine): void {
  if (!line.trimmed) return;
  out.repetitionLines.push({ lineNumber: line.lineNumber, startOffset: line.startOffset, text: line.text });
}

function actionLineBeats(body: string): number {
  const parts = speechParts(body);
  const zhBeats = parts.zh > 0 ? Math.ceil(parts.zh / 60) : 0;
  const enBeats = parts.en > 0 ? Math.ceil(parts.en / 22) : 0;
  return Math.max(1, zhBeats + enBeats);
}

function analyzeSceneBeat(lines: RawLine[]): ScriptAnalysis {
  const out: ScriptAnalysis = {
    format: 'scene-beat',
    sceneCount: 0,
    actionBeats: 0,
    speechZhUnits: 0,
    speechEnWords: 0,
    songZhUnits: 0,
    songEnWords: 0,
    screenChars: 0,
    sfxCount: 0,
    hasEndMarker: false,
    repetitionLines: [],
  };

  for (const line of lines) {
    const text = line.trimmed;
    if (!text) continue;

    if (/^##\s+/u.test(text)) {
      out.sceneCount += 1;
      continue;
    }
    if (/^#{1}\s+|^#{3,6}\s+/u.test(text)) continue;
    if (SCENE_HEADING_FALLBACK_RE.test(text)) {
      out.sceneCount += 1;
      continue;
    }

    const bracket = BRACKET_TAG_RE.exec(text);
    if (bracket) {
      const tag = (bracket[1] ?? '').trim().toUpperCase();
      const rest = (bracket[2] ?? '').trim();
      if (tag === 'VO' || tag === 'OS') {
        const parts = speechParts(dialogueBody(rest));
        out.speechZhUnits += parts.zh;
        out.speechEnWords += parts.en;
        pushRepetitionLine(out, line);
      } else if (tag === 'SFX' || tag === '音效') {
        out.sfxCount += 1;
      } else if (tag === '画面文字' || tag === '字幕') {
        out.screenChars += countScreenChars(stripInlineParens(rest));
        pushRepetitionLine(out, line);
      }
      continue;
    }

    const song = SONG_LINE_RE.exec(text);
    if (song) {
      const lyric = stripInlineParens(dialogueBody(song[1] ?? ''));
      out.songZhUnits += countZhUnits(lyric);
      out.songEnWords += countEnWords(lyric);
      continue;
    }

    const action = ACTION_LINE_RE.exec(text);
    if (action) {
      out.actionBeats += actionLineBeats(action[1] ?? '');
      pushRepetitionLine(out, line);
      continue;
    }

    if (INFO_LINE_RE.test(text)) continue;

    if (END_MARKER_RE.test(text)) {
      out.hasEndMarker = true;
      continue;
    }

    if (STAGE_DIRECTION_RE.test(text)) {
      out.actionBeats += 1;
      pushRepetitionLine(out, line);
      continue;
    }

    const dialogue = DIALOGUE_LINE_RE.exec(text);
    if (dialogue && dialogue[2]) {
      const parts = speechParts(dialogue[2]);
      out.speechZhUnits += parts.zh;
      out.speechEnWords += parts.en;
      pushRepetitionLine(out, line);
      continue;
    }

    out.actionBeats += actionLineBeats(text);
    pushRepetitionLine(out, line);
  }

  return out;
}

function analyzeHollywoodSpec(lines: RawLine[]): ScriptAnalysis {
  const out: ScriptAnalysis = {
    format: 'hollywood-spec',
    sceneCount: 0,
    actionBeats: 0,
    speechZhUnits: 0,
    speechEnWords: 0,
    songZhUnits: 0,
    songEnWords: 0,
    screenChars: 0,
    sfxCount: 0,
    hasEndMarker: false,
    repetitionLines: [],
  };
  let inCharacter = false;
  let actionBuf: string[] = [];

  const flushAction = () => {
    if (actionBuf.length === 0) return;
    const parts = speechParts(actionBuf.join(''));
    const zhBeats = parts.zh > 0 ? Math.ceil(parts.zh / 45) : 0;
    const enBeats = parts.en > 0 ? Math.ceil(parts.en / 22) : 0;
    out.actionBeats += Math.max(1, zhBeats + enBeats);
    actionBuf = [];
  };

  for (const line of lines) {
    const text = line.trimmed;
    if (!text) {
      inCharacter = false;
      flushAction();
      continue;
    }

    if (HW_SCENE_HEADING_RE.test(text)) {
      inCharacter = false;
      flushAction();
      out.sceneCount += 1;
      continue;
    }

    if (/^#+\s+/u.test(text) || HW_TRANSITION_RE.test(text)) {
      inCharacter = false;
      flushAction();
      continue;
    }

    if (END_MARKER_RE.test(text)) {
      inCharacter = false;
      flushAction();
      out.hasEndMarker = true;
      continue;
    }

    if (HW_CUE_RE.test(text)) {
      flushAction();
      inCharacter = true;
      continue;
    }

    if (inCharacter) {
      if (STAGE_DIRECTION_RE.test(text) && text.length <= 40) continue;
      const parts = speechParts(text);
      out.speechZhUnits += parts.zh;
      out.speechEnWords += parts.en;
      pushRepetitionLine(out, line);
      continue;
    }

    actionBuf.push(text);
    pushRepetitionLine(out, line);
  }

  flushAction();
  return out;
}

export function analyzeScriptText(text: string, format: ScriptFormatKind): ScriptAnalysis {
  const normalized = stripCommentsPreserveOffsets(text);
  const lines = toLines(normalized);
  return format === 'hollywood-spec' ? analyzeHollywoodSpec(lines) : analyzeSceneBeat(lines);
}

export function estimateScriptDuration(analysis: ScriptAnalysis, profile: ScriptBookProfile): ScriptDurationEstimate {
  const cps = profile.speechCharsPerSecond;
  const wps = profile.speechEnWordsPerSecond ?? [2.3, 3.0];
  const songCps = profile.songCharsPerSecond ?? [2.6, 3.3];
  const screenCps = profile.onScreenCharsPerSecond ?? [4.0, 5.0];
  const beat = profile.actionBeatSeconds;

  const rawMin = analysis.speechZhUnits / cps[1]
    + analysis.speechEnWords / wps[1]
    + analysis.songZhUnits / songCps[1]
    + analysis.songEnWords / wps[1]
    + analysis.actionBeats * beat[0]
    + analysis.screenChars / screenCps[1];
  const rawMax = analysis.speechZhUnits / cps[0]
    + analysis.speechEnWords / wps[0]
    + analysis.songZhUnits / songCps[0]
    + analysis.songEnWords / wps[0]
    + analysis.actionBeats * beat[1]
    + analysis.screenChars / screenCps[0];

  const estMinSeconds = Math.round(rawMin * 10) / 10;
  const estMaxSeconds = Math.round(rawMax * 10) / 10;
  return {
    estMinSeconds,
    estMaxSeconds,
    midpointSeconds: Math.round(((estMinSeconds + estMaxSeconds) / 2) * 10) / 10,
    targetMinSeconds: profile.targetSeconds.min,
    targetMaxSeconds: profile.targetSeconds.max,
  };
}
