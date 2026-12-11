import { adminDb } from '../firebaseAdmin.ts';
import type { Role } from '../../shared/types.ts';

export async function writeAuditLog(params: {
  actorUid: string;
  actorEmail: string;
  actorRole: Role;
  action: string;
  targetType: string;
  targetId: string;
  before?: unknown;
  after?: unknown;
  reason?: string;
}) {
  const ref = adminDb.collection('auditLogs').doc();
  await ref.set({
    id: ref.id,
    actorUid: params.actorUid,
    actorEmail: params.actorEmail,
    actorRole: params.actorRole,
    action: params.action,
    targetType: params.targetType,
    targetId: params.targetId,
    before: params.before ?? null,
    after: params.after ?? null,
    reason: params.reason ?? '',
    createdAt: new Date().toISOString(),
  });
}
