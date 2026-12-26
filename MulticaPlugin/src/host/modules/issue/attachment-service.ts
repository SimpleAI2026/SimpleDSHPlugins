import { randomUUID, createHash } from 'node:crypto';
import { mkdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { appendOutbox } from '../../db/outbox.ts';
import type { HostDatabase } from '../../db/transaction.ts';
import { DomainError } from './rules.ts';

const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;

export interface AttachmentMetadata {
  id: string;
  workspaceId: string;
  ownerType: 'issue' | 'comment';
  ownerId: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
  sha256: string;
  relativePath: string;
  createdAt: string;
}

export class AttachmentService {
  private readonly host: HostDatabase;
  private readonly stateDir: string;
  constructor(host: HostDatabase, stateDir: string) {
    this.host = host;
    this.stateDir = realpathSync(stateDir);
  }

  async create(input: {
    workspaceId: string;
    ownerType: 'issue' | 'comment';
    ownerId: string;
    filename: string;
    contentType: string;
    bytes: Uint8Array;
  }) {
    const filename = input.filename.trim();
    if (!filename || path.basename(filename) !== filename || filename === '.' || filename === '..') {
      throw new DomainError('invalid_attachment_name', 'Attachment filename must not contain a path');
    }
    if (!input.contentType.trim() || /[\r\n]/.test(input.contentType)) throw new DomainError('invalid_content_type', 'Invalid content type');
    if (input.bytes.byteLength > MAX_ATTACHMENT_BYTES) throw new DomainError('attachment_too_large', 'Attachments are limited to 5 MiB');
    const table = input.ownerType === 'issue' ? 'issues' : 'comments';
    const owner = this.host.db.prepare(`SELECT id FROM ${table} WHERE id=? AND workspace_id=?`).get(input.ownerId, input.workspaceId);
    if (!owner) throw new DomainError('attachment_owner_not_found', 'Attachment owner is not in this workspace');
    const sha256 = createHash('sha256').update(input.bytes).digest('hex');
    const relativePath = `attachments/${sha256}`;
    const root = path.join(this.stateDir, 'attachments');
    mkdirSync(root, { recursive: true, mode: 0o700 });
    const target = path.join(root, sha256);
    const temporary = path.join(root, `.${randomUUID()}.tmp`);
    try {
      writeFileSync(temporary, input.bytes, { mode: 0o600 });
      renameSync(temporary, target);
      const id = randomUUID();
      const now = new Date().toISOString();
      return this.host.write((db) => {
        db.prepare(`INSERT INTO attachments (id,workspace_id,owner_type,owner_id,filename,content_type,size_bytes,sha256,relative_path,created_at)
          VALUES (?,?,?,?,?,?,?,?,?,?)`).run(id, input.workspaceId, input.ownerType, input.ownerId, filename, input.contentType, input.bytes.byteLength, sha256, relativePath, now);
        appendOutbox(db, { workspaceId: input.workspaceId, type: 'attachment.created', entityId: id, occurredAt: now, payload: { ownerType: input.ownerType, ownerId: input.ownerId } });
        return this.getMetadata(input.workspaceId, id)!;
      });
    } finally {
      rmSync(temporary, { force: true });
    }
  }

  getMetadata(workspaceId: string, id: string): AttachmentMetadata | undefined {
    return this.host.db.prepare(`SELECT id,workspace_id AS workspaceId,owner_type AS ownerType,owner_id AS ownerId,
      filename,content_type AS contentType,size_bytes AS sizeBytes,sha256,relative_path AS relativePath,created_at AS createdAt
      FROM attachments WHERE workspace_id=? AND id=?`).get(workspaceId, id) as unknown as AttachmentMetadata | undefined;
  }

  list(workspaceId: string, ownerType: 'issue' | 'comment', ownerId: string) {
    return this.host.db.prepare(`SELECT id,workspace_id AS workspaceId,owner_type AS ownerType,owner_id AS ownerId,
      filename,content_type AS contentType,size_bytes AS sizeBytes,sha256,relative_path AS relativePath,created_at AS createdAt
      FROM attachments WHERE workspace_id=? AND owner_type=? AND owner_id=? ORDER BY created_at`).all(workspaceId, ownerType, ownerId) as unknown as AttachmentMetadata[];
  }

  read(workspaceId: string, id: string): { metadata: unknown; bytes: Uint8Array } {
    const metadata = this.getMetadata(workspaceId, id) as { sizeBytes: number; relativePath: string } | undefined;
    if (!metadata) throw new DomainError('attachment_not_found', 'Attachment not found');
    const target = realpathSync(path.join(this.stateDir, metadata.relativePath));
    const root = `${this.stateDir}${path.sep}`;
    if (!target.startsWith(root)) throw new DomainError('forbidden', 'Attachment path escapes the state directory');
    if (statSync(target).size !== metadata.sizeBytes || statSync(target).size > MAX_ATTACHMENT_BYTES) {
      throw new DomainError('attachment_invalid', 'Attachment size does not match its metadata');
    }
    return { metadata, bytes: readFileSync(target) };
  }
}
