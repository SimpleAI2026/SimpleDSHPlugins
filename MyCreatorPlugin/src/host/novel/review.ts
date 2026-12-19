/**
 * Layer 2 带证据审稿：schema 校验 + 逐字证据校验 + 修订说明/作者豁免/有效阻断计算。
 * 审稿只诊断，不改稿；证据未命中标记 source_mismatch，且不作为有效阻断。
 */
import {
  REVIEW_CATEGORIES,
  REVIEW_SEVERITIES,
  validateDelta,
  type ReviewCategory,
  type ReviewSeverity,
} from './schema.ts';
import { contentHash, normalizeText } from './store.ts';

export interface ReviewFinding {
  id: string;
  severity: ReviewSeverity;
  category: ReviewCategory;
  message: string;
  suggestion: string;
  evidence: { quote: string; [key: string]: unknown };
  [key: string]: unknown;
}

export interface ReviewFile {
  schema_version: 1;
  runId?: string;
  chapter?: number;
  findings: ReviewFinding[];
  [key: string]: unknown;
}

export interface VerifiedReviewFinding extends ReviewFinding {
  verified: boolean;
  source_mismatch: boolean;
  source_line?: number;
  source_offset?: number;
}

export interface ReviewSummary {
  blocker: number;
  major: number;
  minor: number;
  source_mismatch: number;
  findings: number;
}

export interface VerifiedReview {
  schema_version: 1;
  runId?: string;
  chapter?: number;
  targetHash: string;
  verifiedAt: string;
  summary: ReviewSummary;
  findings: VerifiedReviewFinding[];
}

export interface RevisionNote {
  findingId: string;
  disposition: 'applied' | 'not_applied' | 'waived';
  note?: string;
}

export interface RevisionNotes {
  schema_version?: 1;
  notes: RevisionNote[];
}

export interface Waiver {
  findingId: string;
  reason: string;
  note?: string;
  waivedAt?: string;
}

export function stripJsonFence(text: string): string {
  const trimmed = normalizeText(text).trim();
  if (trimmed.startsWith('```')) {
    const withoutFirst = trimmed.replace(/^```[^\n]*\n?/, '');
    const withoutLast = withoutFirst.replace(/\n?```\s*$/, '');
    return withoutLast.trim();
  }
  return trimmed;
}

export function validateDeltaFromValue(value: unknown): { ok: boolean; errors: string[] } {
  return validateDelta(value);
}

export function parseJsonLoose(text: string): { ok: true; value: any } | { ok: false; error: string } {
  const candidate = stripJsonFence(text);
  try {
    return { ok: true, value: JSON.parse(candidate) };
  } catch (first) {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return { ok: true, value: JSON.parse(candidate.slice(start, end + 1)) };
      } catch {
        /* fall through */
      }
    }
    return { ok: false, error: first instanceof Error ? first.message : String(first) };
  }
}

export function validateReview(value: unknown): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return { ok: false, errors: ['review.json 必须是 JSON 对象'] };
  }
  const record = value as Record<string, any>;
  if (record.schema_version !== undefined && record.schema_version !== 1) errors.push('review.schema_version 必须为 1');
  if (!Array.isArray(record.findings)) {
    return { ok: false, errors: [...errors, 'review.findings 必须是数组'] };
  }
  const seen = new Set<string>();
  record.findings.forEach((finding: any, index: number) => {
    const where = `findings[${index}]`;
    if (typeof finding !== 'object' || finding === null || Array.isArray(finding)) {
      errors.push(`${where} 必须是对象`);
      return;
    }
    if (typeof finding.id !== 'string' || !finding.id.trim()) errors.push(`${where}.id 必须是非空字符串`);
    else if (seen.has(finding.id.trim())) errors.push(`${where}.id 重复：${finding.id}`);
    else seen.add(finding.id.trim());
    if (!REVIEW_SEVERITIES.includes(finding.severity)) errors.push(`${where}.severity 非法`);
    if (!REVIEW_CATEGORIES.includes(finding.category)) errors.push(`${where}.category 非法`);
    if (typeof finding.message !== 'string' || !finding.message.trim()) errors.push(`${where}.message 必须是非空字符串`);
    if (typeof finding.suggestion !== 'string') errors.push(`${where}.suggestion 必须是字符串`);
    if (typeof finding.evidence !== 'object' || finding.evidence === null || Array.isArray(finding.evidence)) {
      errors.push(`${where}.evidence 必须是对象`);
    } else if (typeof finding.evidence.quote !== 'string' || !finding.evidence.quote.trim()) {
      errors.push(`${where}.evidence.quote 必须是非空字符串`);
    }
  });
  return { ok: errors.length === 0, errors };
}

export function verifyReviewFindings(
  review: ReviewFile,
  targetText: string,
  options: { runId?: string; chapter?: number; verifiedAt?: string } = {},
): VerifiedReview {
  const normalized = normalizeText(targetText);
  const findings: VerifiedReviewFinding[] = review.findings.map((finding) => {
    const quote = normalizeText(finding.evidence?.quote || '').trim();
    const offset = quote ? normalized.indexOf(quote) : -1;
    const verified = offset >= 0;
    let line: number | undefined;
    if (verified) {
      let count = 1;
      for (let i = 0; i < offset; i += 1) if (normalized.charCodeAt(i) === 10) count += 1;
      line = count;
    }
    return {
      ...finding,
      verified,
      source_mismatch: !verified,
      ...(verified ? { source_line: line, source_offset: offset } : {}),
    };
  });
  const summary: ReviewSummary = {
    blocker: findings.filter((item) => item.severity === 'blocker' && item.verified).length,
    major: findings.filter((item) => item.severity === 'major' && item.verified).length,
    minor: findings.filter((item) => item.severity === 'minor' && item.verified).length,
    source_mismatch: findings.filter((item) => item.source_mismatch).length,
    findings: findings.length,
  };
  return {
    schema_version: 1,
    ...(options.runId !== undefined ? { runId: options.runId } : {}),
    ...(options.chapter !== undefined ? { chapter: options.chapter } : {}),
    targetHash: contentHash(normalized),
    verifiedAt: options.verifiedAt || new Date().toISOString(),
    summary,
    findings,
  };
}

export function validateRevisionNotes(value: unknown): { ok: boolean; errors: string[]; notes: RevisionNote[] } {
  const errors: string[] = [];
  const notes: RevisionNote[] = [];
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return { ok: false, errors: ['revision-notes.json 必须是 JSON 对象'], notes };
  }
  const record = value as Record<string, any>;
  if (record.schema_version !== undefined && record.schema_version !== 1) errors.push('revision-notes.schema_version 必须为 1');
  if (!Array.isArray(record.notes)) {
    return { ok: false, errors: [...errors, 'revision-notes.notes 必须是数组'], notes };
  }
  const seen = new Set<string>();
  record.notes.forEach((note: any, index: number) => {
    const where = `notes[${index}]`;
    if (typeof note !== 'object' || note === null) {
      errors.push(`${where} 必须是对象`);
      return;
    }
    if (typeof note.findingId !== 'string' || !note.findingId.trim()) errors.push(`${where}.findingId 必须是非空字符串`);
    else if (seen.has(note.findingId)) errors.push(`${where}.findingId 重复`);
    else seen.add(note.findingId);
    if (!['applied', 'not_applied', 'waived'].includes(note.disposition)) errors.push(`${where}.disposition 非法`);
    if (note.note !== undefined && typeof note.note !== 'string') errors.push(`${where}.note 必须是字符串`);
    if (typeof note.findingId === 'string' && typeof note.disposition === 'string') {
      notes.push({
        findingId: note.findingId,
        disposition: note.disposition,
        ...(typeof note.note === 'string' ? { note: note.note } : {}),
      });
    }
  });
  return { ok: errors.length === 0, errors, notes };
}

export function validateWaivers(value: unknown): { ok: boolean; errors: string[]; waivers: Waiver[] } {
  if (value === undefined) return { ok: true, errors: [], waivers: [] };
  if (!Array.isArray(value)) return { ok: false, errors: ['waivers 必须是数组'], waivers: [] };
  const errors: string[] = [];
  const waivers: Waiver[] = [];
  value.forEach((item: any, index: number) => {
    if (typeof item !== 'object' || item === null) {
      errors.push(`waivers[${index}] 必须是对象`);
      return;
    }
    if (typeof item.findingId !== 'string' || !item.findingId.trim()) errors.push(`waivers[${index}].findingId 必须是非空字符串`);
    if (typeof item.reason !== 'string' || !item.reason.trim()) errors.push(`waivers[${index}].reason 必须填写`);
    if (typeof item.findingId === 'string' && typeof item.reason === 'string' && item.reason.trim()) {
      waivers.push({
        findingId: item.findingId,
        reason: item.reason.trim(),
        ...(typeof item.note === 'string' && item.note.trim() ? { note: item.note.trim() } : {}),
        ...(typeof item.waivedAt === 'string' ? { waivedAt: item.waivedAt } : {}),
      });
    }
  });
  return { ok: errors.length === 0, errors, waivers };
}

export interface BlockerDecision {
  findingId: string;
  severity: ReviewSeverity;
  status: 'effective' | 'waived' | 'resolved' | 'source_mismatch' | 'non_blocking';
}

export function assessFindings(
  verified: VerifiedReview,
  options: {
    acceptedArtifact: 'draft.md' | 'revision.md';
    revisionNotes?: RevisionNotes | null;
    waivers?: Waiver[];
  },
): {
  decisions: BlockerDecision[];
  effectiveBlockers: VerifiedReviewFinding[];
  waived: string[];
  resolved: string[];
  unknownWaiverIds: string[];
} {
  const waiverIds = new Set((options.waivers || []).map((item) => item.findingId));
  const appliedIds = new Set(
    options.acceptedArtifact === 'revision.md'
      ? (options.revisionNotes?.notes || []).filter((note) => note.disposition === 'applied').map((note) => note.findingId)
      : [],
  );
  const knownIds = new Set(verified.findings.map((item) => item.id));
  const unknownWaiverIds = [...waiverIds].filter((id) => !knownIds.has(id));
  const decisions: BlockerDecision[] = [];
  const effectiveBlockers: VerifiedReviewFinding[] = [];
  const waived: string[] = [];
  const resolved: string[] = [];
  for (const finding of verified.findings) {
    if (finding.severity !== 'blocker') {
      decisions.push({ findingId: finding.id, severity: finding.severity, status: 'non_blocking' });
      continue;
    }
    if (!finding.verified || finding.source_mismatch) {
      decisions.push({ findingId: finding.id, severity: finding.severity, status: 'source_mismatch' });
      continue;
    }
    if (appliedIds.has(finding.id)) {
      decisions.push({ findingId: finding.id, severity: finding.severity, status: 'resolved' });
      resolved.push(finding.id);
      continue;
    }
    if (waiverIds.has(finding.id)) {
      decisions.push({ findingId: finding.id, severity: finding.severity, status: 'waived' });
      waived.push(finding.id);
      continue;
    }
    decisions.push({ findingId: finding.id, severity: finding.severity, status: 'effective' });
    effectiveBlockers.push(finding);
  }
  return { decisions, effectiveBlockers, waived, resolved, unknownWaiverIds };
}

export function summarizeAssessment(decisions: BlockerDecision[], summary: ReviewSummary): {
  blocker: number;
  major: number;
  minor: number;
  source_mismatch: number;
  waived: number;
  resolved: number;
  effective_blocker: number;
} {
  return {
    blocker: summary.blocker,
    major: summary.major,
    minor: summary.minor,
    source_mismatch: summary.source_mismatch,
    waived: decisions.filter((d) => d.status === 'waived').length,
    resolved: decisions.filter((d) => d.status === 'resolved').length,
    effective_blocker: decisions.filter((d) => d.status === 'effective').length,
  };
}
