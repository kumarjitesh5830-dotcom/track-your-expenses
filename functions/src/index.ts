import { onSchedule } from 'firebase-functions/v2/scheduler';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import * as admin from 'firebase-admin';

admin.initializeApp();

const DATABASE_ID = process.env.FIRESTORE_DATABASE_ID || '(default)';
const db = DATABASE_ID === '(default)' ? admin.firestore() : admin.firestore();

function computeNextDate(currentYmd: string, frequency: string, intervalDays?: number): string {
  const [y, m, d] = currentYmd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (frequency === 'daily') dt.setUTCDate(dt.getUTCDate() + 1);
  else if (frequency === 'weekly') dt.setUTCDate(dt.getUTCDate() + 7);
  else if (frequency === 'monthly') dt.setUTCMonth(dt.getUTCMonth() + 1);
  else if (frequency === 'yearly') dt.setUTCFullYear(dt.getUTCFullYear() + 1);
  else dt.setUTCDate(dt.getUTCDate() + (intervalDays && intervalDays > 0 ? intervalDays : 30));
  return dt.toISOString().slice(0, 10);
}

/**
 * Scheduled daily processor that executes due recurring payments across all users
 * with idempotency keys and atomic balance updates.
 */
export const processRecurringPayments = onSchedule('every day 00:15', async () => {
  const today = new Date().toISOString().slice(0, 10);
  const dueSnap = await db
    .collectionGroup('recurring')
    .where('active', '==', true)
    .where('nextRunDate', '<=', today)
    .limit(200)
    .get();

  for (const recDoc of dueSnap.docs) {
    const rec = recDoc.data();
    const uid = rec.uid as string;
    const accountId = rec.accountId as string;
    const runDate = rec.nextRunDate as string;
    const idempotencyKey = `rec_${recDoc.id}_${runDate}`;

    await db.runTransaction(async (tx) => {
      const txRef = db.collection('users').doc(uid).collection('transactions').doc(idempotencyKey);
      const existingTx = await tx.get(txRef);
      if (existingTx.exists) return;

      const accountRef = db.collection('users').doc(uid).collection('accounts').doc(accountId);
      const accountSnap = await tx.get(accountRef);
      if (!accountSnap.exists) return;

      const currentBal = (accountSnap.data()?.currentBalanceMinor as number) || 0;
      const delta = rec.type === 'income' ? rec.amountMinor : -rec.amountMinor;

      tx.set(txRef, {
        uid,
        type: rec.type,
        title: rec.title,
        amountMinor: rec.amountMinor,
        categoryId: rec.categoryId || '',
        accountId,
        date: runDate,
        time: '00:15',
        merchant: rec.title,
        paymentMethod: 'Recurring Auto-Debit',
        notes: 'Processed automatically by scheduled recurring engine',
        tags: ['recurring', rec.kind],
        idempotencyKey,
        recurringId: recDoc.id,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      tx.update(accountRef, {
        currentBalanceMinor: currentBal + delta,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      const nextRunDate = computeNextDate(runDate, rec.frequency, rec.intervalDays);
      tx.update(recDoc.ref, {
        lastRunDate: runDate,
        nextRunDate,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      const notifRef = db.collection('users').doc(uid).collection('notifications').doc();
      tx.set(notifRef, {
        uid,
        kind: 'recurring',
        title: `Recurring ${rec.type}: ${rec.title}`,
        message: `Processed scheduled ${rec.kind} entry on ${runDate}.`,
        read: false,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    });
  }
});

/**
 * Bootstrap or assign admin custom claims securely (server-side only).
 * Only existing admins or the configured bootstrap owner can invoke.
 */
export const grantAdminRole = onCall(async (request) => {
  if (!request.auth || !request.auth.token.email_verified) {
    throw new HttpsError('unauthenticated', 'Verified authentication required.');
  }
  const callerEmail = request.auth.token.email || '';
  const callerAdminDoc = await db.collection('admins').doc(request.auth.uid).get();
  const bootstrapOwner = process.env.BOOTSTRAP_ADMIN_EMAIL || 'kumarjitesh5830@gmail.com';

  if (!callerAdminDoc.exists && callerEmail !== bootstrapOwner) {
    throw new HttpsError('permission-denied', 'Only verified administrators can grant admin claims.');
  }

  const targetUid = String(request.data?.targetUid || request.auth.uid);
  await admin.auth().setCustomUserClaims(targetUid, { admin: true });
  await db.collection('admins').doc(targetUid).set({
    uid: targetUid,
    grantedBy: request.auth.uid,
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
  });
  await db.collection('users').doc(targetUid).set({ role: 'admin' }, { merge: true });

  return { ok: true, targetUid };
});
