import { adminDb } from '../firebaseAdmin.ts';
import type { NotificationDoc } from '../../shared/types.ts';

export async function createNotification(params: {
  userId: string;
  title: string;
  body: string;
  type: NotificationDoc['type'];
  link?: string;
}) {
  const ref = adminDb.collection('notifications').doc();
  await ref.set({
    id: ref.id,
    userId: params.userId,
    title: params.title,
    body: params.body,
    type: params.type,
    link: params.link ?? '',
    isRead: false,
    createdAt: new Date().toISOString(),
    readAt: null,
  });
}
