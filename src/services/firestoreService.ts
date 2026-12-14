import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  limit,
  serverTimestamp,
  runTransaction,
  writeBatch,
  Timestamp,
} from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { db, auth, storage } from '../firebase/config';
import { handleFirestoreError, OperationType } from '../firebase/errors';
import type {
  Account,
  AppNotification,
  Asset,
  BrandingConfig,
  Budget,
  Category,
  CurrencyCode,
  GoalLog,
  Liability,
  NumberFormatLocale,
  RecurringPayment,
  SavingsGoal,
  Scenario,
  Transaction,
  UserPreference,
  UserProfile,
} from '../types/finance';
import { computeTransactionBalanceEffects } from '../utils/money';
import { createDefaultPreferences, DEFAULT_CATEGORIES_SEED } from '../utils/defaultData';

function assertDb() {
  if (!db) throw new Error('Firestore is not configured.');
  return db;
}

function toIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out;
}

export function generateCleanId(prefix = 'id'): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

// ---------- Profile & Preferences ----------

export async function ensureUserProfile(
  uid: string,
  data: { displayName: string; email: string; photoURL?: string; currency?: CurrencyCode; locale?: NumberFormatLocale }
): Promise<UserProfile> {
  const database = assertDb();
  const userRef = doc(database, 'users', uid);

  try {
    return await runTransaction(database, async (transaction) => {
      const snap = await transaction.get(userRef);
      if (snap.exists()) {
        const d = snap.data();
        return {
          uid: d.uid,
          displayName: d.displayName,
          email: d.email,
          photoURL: d.photoURL,
          currency: d.currency,
          locale: d.locale,
          role: d.role,
          onboardingCompleted: d.onboardingCompleted,
          createdAt: toIso(d.createdAt),
          updatedAt: toIso(d.updatedAt),
        };
      }

      const cleanDisplayName = (data.displayName || 'Account Owner').trim().slice(0, 100) || 'Account Owner';
      const cleanEmail = (data.email || '').trim().slice(0, 200);
      const cleanPhoto = data.photoURL?.trim() ? data.photoURL.trim().slice(0, 500) : undefined;

      const payload = stripUndefined({
        uid,
        displayName: cleanDisplayName,
        email: cleanEmail.length >= 3 ? cleanEmail : 'owner@example.com',
        photoURL: cleanPhoto,
        currency: data.currency || 'INR',
        locale: data.locale || 'en-IN',
        role: 'user',
        onboardingCompleted: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      transaction.set(userRef, payload);
      const nowIso = new Date().toISOString();
      return {
        uid,
        displayName: payload.displayName as string,
        email: payload.email as string,
        photoURL: payload.photoURL as string | undefined,
        currency: payload.currency as CurrencyCode,
        locale: payload.locale as NumberFormatLocale,
        role: 'user',
        onboardingCompleted: false,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}`, auth);
  }
}

export async function updateUserProfileDoc(
  uid: string,
  updates: Partial<Pick<UserProfile, 'displayName' | 'email' | 'photoURL' | 'currency' | 'locale' | 'onboardingCompleted'>>
): Promise<void> {
  const database = assertDb();
  const path = `users/${uid}`;
  try {
    const clean = stripUndefined({
      ...updates,
      displayName: updates.displayName?.trim() ? updates.displayName.trim().slice(0, 100) : undefined,
      photoURL: updates.photoURL?.trim() ? updates.photoURL.trim().slice(0, 500) : undefined,
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(database, 'users', uid), clean);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path, auth);
  }
}

export async function checkIsAdminUser(uid: string, email?: string | null, emailVerified?: boolean): Promise<boolean> {
  if (email === 'kumarjitesh5830@gmail.com' && emailVerified) return true;
  const database = assertDb();
  try {
    const snap = await getDoc(doc(database, 'admins', uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function getOrCreateUserPreferences(uid: string): Promise<UserPreference> {
  const database = assertDb();
  const prefRef = doc(database, 'users', uid, 'preferences', 'default');
  try {
    return await runTransaction(database, async (transaction) => {
      const snap = await transaction.get(prefRef);
      if (snap.exists()) {
        const d = snap.data();
        return {
          ...createDefaultPreferences(uid),
          ...d,
          updatedAt: toIso(d.updatedAt),
        } as UserPreference;
      }
      const defaults = createDefaultPreferences(uid);
      const { updatedAt: _omit, ...rest } = defaults;
      transaction.set(prefRef, { ...rest, updatedAt: serverTimestamp() });
      return defaults;
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/preferences/default`, auth);
  }
}

export async function saveUserPreferences(uid: string, patch: Partial<UserPreference>): Promise<void> {
  const database = assertDb();
  const prefRef = doc(database, 'users', uid, 'preferences', 'default');
  const { uid: _omitUid, updatedAt: _omitUpdatedAt, ...safePatch } = patch;
  try {
    const clean = stripUndefined({
      ...safePatch,
      updatedAt: serverTimestamp(),
    });
    await updateDoc(prefRef, clean);
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === 'not-found') {
      try {
        const defaults = createDefaultPreferences(uid);
        const { updatedAt: _omit, ...rest } = defaults;
        await setDoc(
          prefRef,
          stripUndefined({
            ...rest,
            ...safePatch,
            uid,
            updatedAt: serverTimestamp(),
          })
        );
        return;
      } catch (innerErr) {
        handleFirestoreError(innerErr, OperationType.CREATE, `users/${uid}/preferences/default`, auth);
      }
    }
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/preferences/default`, auth);
  }
}

// ---------- Initial Workspace Starter Pack (only explicit or first verified user setup) ----------

export async function seedStarterWorkspace(uid: string, currency: CurrencyCode = 'INR'): Promise<void> {
  const database = assertDb();
  const batch = writeBatch(database);

  const primaryBankId = generateCleanId('acc_bank');
  const cashWalletId = generateCleanId('acc_cash');

  batch.set(doc(database, 'users', uid, 'accounts', primaryBankId), {
    uid,
    name: 'Primary Bank Account',
    type: 'bank',
    openingBalanceMinor: 0,
    currentBalanceMinor: 0,
    currency,
    institution: 'Primary Bank',
    color: '#7C3AED',
    isArchived: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(database, 'users', uid, 'accounts', cashWalletId), {
    uid,
    name: 'Cash Wallet',
    type: 'cash',
    openingBalanceMinor: 0,
    currentBalanceMinor: 0,
    currency,
    color: '#10B981',
    isArchived: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  for (const cat of DEFAULT_CATEGORIES_SEED) {
    const catId = generateCleanId('cat');
    batch.set(doc(database, 'users', uid, 'categories', catId), {
      uid,
      name: cat.name,
      kind: cat.kind,
      color: cat.color,
      icon: cat.icon,
      isEssential: cat.isEssential,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  batch.update(doc(database, 'users', uid), {
    onboardingCompleted: true,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/starter`, auth);
  }
}

// ---------- Collection Fetchers ----------

export async function fetchUserSubcollection<T>(
  uid: string,
  subcollection: string,
  maxDocs = 250,
  orderField?: string
): Promise<T[]> {
  const database = assertDb();
  const path = `users/${uid}/${subcollection}`;
  try {
    const constraints = [where('uid', '==', uid), ...(orderField ? [orderBy(orderField, 'desc')] : []), limit(maxDocs)];
    const q = query(collection(database, 'users', uid, subcollection), ...constraints);
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const raw = d.data();
      return {
        ...raw,
        id: d.id,
        createdAt: raw.createdAt ? toIso(raw.createdAt) : undefined,
        updatedAt: raw.updatedAt ? toIso(raw.updatedAt) : undefined,
      } as T;
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path, auth);
  }
}

// ---------- Accounts ----------

export async function createAccountDoc(
  uid: string,
  input: Omit<Account, 'id' | 'uid' | 'createdAt' | 'updatedAt'>
): Promise<Account> {
  const database = assertDb();
  const id = generateCleanId('acc');
  const path = `users/${uid}/accounts/${id}`;
  try {
    const payload = stripUndefined({
      uid,
      name: input.name.trim().slice(0, 80),
      type: input.type,
      openingBalanceMinor: Math.round(input.openingBalanceMinor),
      currentBalanceMinor: Math.round(input.currentBalanceMinor),
      currency: input.currency,
      institution: input.institution?.trim().slice(0, 80) || undefined,
      lastFour: input.lastFour?.trim().slice(0, 4) || undefined,
      color: input.color?.slice(0, 20) || '#7C3AED',
      isArchived: Boolean(input.isArchived),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(database, 'users', uid, 'accounts', id), payload);
    const now = new Date().toISOString();
    return { ...input, id, uid, createdAt: now, updatedAt: now };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path, auth);
  }
}

export async function updateAccountDoc(
  uid: string,
  accountId: string,
  patch: Partial<Omit<Account, 'id' | 'uid' | 'createdAt' | 'updatedAt'>>
): Promise<void> {
  const database = assertDb();
  const path = `users/${uid}/accounts/${accountId}`;
  try {
    const clean = stripUndefined({
      ...patch,
      name: patch.name?.trim().slice(0, 80),
      institution: patch.institution?.trim().slice(0, 80),
      lastFour: patch.lastFour?.trim().slice(0, 4),
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(database, 'users', uid, 'accounts', accountId), clean);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path, auth);
  }
}

export async function deleteAccountDoc(uid: string, accountId: string): Promise<void> {
  const database = assertDb();
  const path = `users/${uid}/accounts/${accountId}`;
  try {
    await deleteDoc(doc(database, 'users', uid, 'accounts', accountId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path, auth);
  }
}

// ---------- Categories ----------

export async function createCategoryDoc(
  uid: string,
  input: Omit<Category, 'id' | 'uid' | 'createdAt' | 'updatedAt'>
): Promise<Category> {
  const database = assertDb();
  const id = generateCleanId('cat');
  try {
    await setDoc(doc(database, 'users', uid, 'categories', id), {
      uid,
      name: input.name.trim().slice(0, 60),
      kind: input.kind,
      color: input.color.slice(0, 20),
      icon: input.icon.slice(0, 40),
      isEssential: Boolean(input.isEssential),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const now = new Date().toISOString();
    return { ...input, id, uid, createdAt: now, updatedAt: now };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${uid}/categories/${id}`, auth);
  }
}

export async function updateCategoryDoc(
  uid: string,
  categoryId: string,
  patch: Partial<Omit<Category, 'id' | 'uid' | 'createdAt' | 'updatedAt'>>
): Promise<void> {
  const database = assertDb();
  try {
    await updateDoc(
      doc(database, 'users', uid, 'categories', categoryId),
      stripUndefined({ ...patch, updatedAt: serverTimestamp() })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/categories/${categoryId}`, auth);
  }
}

export async function deleteCategoryDoc(uid: string, categoryId: string): Promise<void> {
  const database = assertDb();
  try {
    await deleteDoc(doc(database, 'users', uid, 'categories', categoryId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/categories/${categoryId}`, auth);
  }
}

// ---------- Atomic Transaction Engine ----------

export async function createTransactionAtomic(
  uid: string,
  input: Omit<Transaction, 'id' | 'uid' | 'createdAt' | 'updatedAt'>
): Promise<Transaction> {
  const database = assertDb();
  const txId = input.idempotencyKey ? input.idempotencyKey.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128) : generateCleanId('tx');
  const txRef = doc(database, 'users', uid, 'transactions', txId);

  try {
    await runTransaction(database, async (transaction) => {
      const existingSnap = await transaction.get(txRef);
      if (existingSnap.exists()) {
        return; // Idempotent guard prevents duplicate processing
      }

      const effects = computeTransactionBalanceEffects(
        input.type,
        input.amountMinor,
        input.accountId,
        input.toAccountId
      );

      const accountReads: Array<{ ref: ReturnType<typeof doc>; snap: Awaited<ReturnType<typeof transaction.get>>; delta: number }> = [];
      for (const eff of effects) {
        const accRef = doc(database, 'users', uid, 'accounts', eff.accountId);
        const accSnap = await transaction.get(accRef);
        if (!accSnap.exists()) throw new Error('Referenced account does not exist.');
        accountReads.push({ ref: accRef, snap: accSnap, delta: eff.deltaMinor });
      }

      for (const item of accountReads) {
        const accData = item.snap.data() as { currentBalanceMinor?: number } | undefined;
        const prevBal = Number(accData?.currentBalanceMinor || 0);
        transaction.update(item.ref, {
          currentBalanceMinor: prevBal + item.delta,
          updatedAt: serverTimestamp(),
        });
      }

      const txPayload = stripUndefined({
        uid,
        type: input.type,
        title: input.title.trim().slice(0, 120),
        amountMinor: Math.abs(Math.round(input.amountMinor)),
        categoryId: input.categoryId || undefined,
        accountId: input.accountId,
        toAccountId: input.type === 'transfer' && input.toAccountId ? input.toAccountId : undefined,
        date: input.date.slice(0, 10),
        time: input.time.slice(0, 8),
        merchant: input.merchant?.trim().slice(0, 100) || undefined,
        paymentMethod: input.paymentMethod?.trim().slice(0, 60) || undefined,
        notes: input.notes?.trim().slice(0, 600) || undefined,
        tags: input.tags?.slice(0, 12).map((t) => t.trim().slice(0, 40)).filter(Boolean) || undefined,
        receiptUrl: input.receiptUrl?.slice(0, 500) || undefined,
        idempotencyKey: input.idempotencyKey?.slice(0, 128) || undefined,
        recurringId: input.recurringId?.slice(0, 128) || undefined,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      transaction.set(txRef, txPayload);
    });

    const now = new Date().toISOString();
    return { ...input, id: txId, uid, createdAt: now, updatedAt: now };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${uid}/transactions/${txId}`, auth);
  }
}

export async function updateTransactionAtomic(
  uid: string,
  txId: string,
  newInput: Omit<Transaction, 'id' | 'uid' | 'createdAt' | 'updatedAt'>
): Promise<void> {
  const database = assertDb();
  const txRef = doc(database, 'users', uid, 'transactions', txId);

  try {
    await runTransaction(database, async (transaction) => {
      const oldSnap = await transaction.get(txRef);
      if (!oldSnap.exists()) throw new Error('Transaction not found.');
      const old = oldSnap.data() as Transaction;

      const oldEffects = computeTransactionBalanceEffects(old.type, old.amountMinor, old.accountId, old.toAccountId);
      const newEffects = computeTransactionBalanceEffects(
        newInput.type,
        newInput.amountMinor,
        newInput.accountId,
        newInput.toAccountId
      );

      // Net delta per accountId
      const netDeltas = new Map<string, number>();
      for (const eff of oldEffects) {
        netDeltas.set(eff.accountId, (netDeltas.get(eff.accountId) || 0) - eff.deltaMinor);
      }
      for (const eff of newEffects) {
        netDeltas.set(eff.accountId, (netDeltas.get(eff.accountId) || 0) + eff.deltaMinor);
      }

      const accUpdates: Array<{ ref: ReturnType<typeof doc>; nextBal: number }> = [];
      for (const [accId, delta] of netDeltas.entries()) {
        if (delta === 0) continue;
        const accRef = doc(database, 'users', uid, 'accounts', accId);
        const accSnap = await transaction.get(accRef);
        if (!accSnap.exists()) throw new Error('Referenced account not found.');
        const currentBal = Number(accSnap.data()?.currentBalanceMinor || 0);
        accUpdates.push({ ref: accRef, nextBal: currentBal + delta });
      }

      for (const upd of accUpdates) {
        transaction.update(upd.ref, {
          currentBalanceMinor: upd.nextBal,
          updatedAt: serverTimestamp(),
        });
      }

      transaction.update(
        txRef,
        stripUndefined({
          type: newInput.type,
          title: newInput.title.trim().slice(0, 120),
          amountMinor: Math.abs(Math.round(newInput.amountMinor)),
          categoryId: newInput.categoryId || '',
          accountId: newInput.accountId,
          toAccountId: newInput.type === 'transfer' && newInput.toAccountId ? newInput.toAccountId : '',
          date: newInput.date.slice(0, 10),
          time: newInput.time.slice(0, 8),
          merchant: newInput.merchant?.trim().slice(0, 100) || '',
          paymentMethod: newInput.paymentMethod?.trim().slice(0, 60) || '',
          notes: newInput.notes?.trim().slice(0, 600) || '',
          tags: newInput.tags?.slice(0, 12).map((t) => t.trim().slice(0, 40)).filter(Boolean) || [],
          receiptUrl: newInput.receiptUrl?.slice(0, 500) || '',
          updatedAt: serverTimestamp(),
        })
      );
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/transactions/${txId}`, auth);
  }
}

export async function deleteTransactionAtomic(uid: string, txId: string): Promise<void> {
  const database = assertDb();
  const txRef = doc(database, 'users', uid, 'transactions', txId);

  try {
    await runTransaction(database, async (transaction) => {
      const snap = await transaction.get(txRef);
      if (!snap.exists()) return;
      const old = snap.data() as Transaction;
      const effects = computeTransactionBalanceEffects(old.type, old.amountMinor, old.accountId, old.toAccountId);

      const accUpdates: Array<{ ref: ReturnType<typeof doc>; nextBal: number }> = [];
      for (const eff of effects) {
        const accRef = doc(database, 'users', uid, 'accounts', eff.accountId);
        const accSnap = await transaction.get(accRef);
        if (accSnap.exists()) {
          const bal = Number(accSnap.data()?.currentBalanceMinor || 0);
          accUpdates.push({ ref: accRef, nextBal: bal - eff.deltaMinor });
        }
      }

      for (const upd of accUpdates) {
        transaction.update(upd.ref, {
          currentBalanceMinor: upd.nextBal,
          updatedAt: serverTimestamp(),
        });
      }

      transaction.delete(txRef);
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/transactions/${txId}`, auth);
  }
}

// ---------- Budgets ----------

export async function createBudgetDoc(
  uid: string,
  input: Omit<Budget, 'id' | 'uid' | 'createdAt' | 'updatedAt'>
): Promise<Budget> {
  const database = assertDb();
  const id = generateCleanId('bgt');
  try {
    await setDoc(
      doc(database, 'users', uid, 'budgets', id),
      stripUndefined({
        uid,
        name: input.name.trim().slice(0, 80),
        period: input.period,
        categoryId: input.categoryId || undefined,
        limitMinor: Math.max(1, Math.round(input.limitMinor)),
        rolloverEnabled: Boolean(input.rolloverEnabled),
        rolloverMinor: Math.round(input.rolloverMinor || 0),
        startDate: input.startDate || undefined,
        endDate: input.endDate || undefined,
        alertThresholds: input.alertThresholds || [50, 75, 90, 100],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    const now = new Date().toISOString();
    return { ...input, id, uid, createdAt: now, updatedAt: now };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${uid}/budgets/${id}`, auth);
  }
}

export async function updateBudgetDoc(
  uid: string,
  budgetId: string,
  patch: Partial<Omit<Budget, 'id' | 'uid' | 'createdAt' | 'updatedAt'>>
): Promise<void> {
  const database = assertDb();
  try {
    await updateDoc(
      doc(database, 'users', uid, 'budgets', budgetId),
      stripUndefined({ ...patch, updatedAt: serverTimestamp() })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/budgets/${budgetId}`, auth);
  }
}

export async function deleteBudgetDoc(uid: string, budgetId: string): Promise<void> {
  const database = assertDb();
  try {
    await deleteDoc(doc(database, 'users', uid, 'budgets', budgetId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/budgets/${budgetId}`, auth);
  }
}

// ---------- Savings Goals & Logs ----------

export async function createGoalDoc(
  uid: string,
  input: Omit<SavingsGoal, 'id' | 'uid' | 'createdAt' | 'updatedAt'>
): Promise<SavingsGoal> {
  const database = assertDb();
  const id = generateCleanId('goal');
  try {
    await setDoc(
      doc(database, 'users', uid, 'goals', id),
      stripUndefined({
        uid,
        name: input.name.trim().slice(0, 100),
        targetMinor: Math.max(1, Math.round(input.targetMinor)),
        currentMinor: Math.max(0, Math.round(input.currentMinor)),
        targetDate: input.targetDate.slice(0, 10),
        linkedAccountId: input.linkedAccountId || undefined,
        priority: input.priority,
        color: input.color || '#7C3AED',
        completedAt: input.completedAt || undefined,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    const now = new Date().toISOString();
    return { ...input, id, uid, createdAt: now, updatedAt: now };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${uid}/goals/${id}`, auth);
  }
}

export async function updateGoalDoc(
  uid: string,
  goalId: string,
  patch: Partial<Omit<SavingsGoal, 'id' | 'uid' | 'createdAt' | 'updatedAt'>>
): Promise<void> {
  const database = assertDb();
  try {
    await updateDoc(
      doc(database, 'users', uid, 'goals', goalId),
      stripUndefined({ ...patch, updatedAt: serverTimestamp() })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/goals/${goalId}`, auth);
  }
}

export async function deleteGoalDoc(uid: string, goalId: string): Promise<void> {
  const database = assertDb();
  try {
    await deleteDoc(doc(database, 'users', uid, 'goals', goalId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/goals/${goalId}`, auth);
  }
}

export async function recordGoalEventAtomic(
  uid: string,
  goalId: string,
  kind: 'contribution' | 'withdrawal',
  amountMinor: number,
  note: string,
  date: string
): Promise<GoalLog> {
  const database = assertDb();
  const logId = generateCleanId('glog');
  const goalRef = doc(database, 'users', uid, 'goals', goalId);
  const logRef = doc(database, 'users', uid, 'goalLogs', logId);
  const absAmount = Math.abs(Math.round(amountMinor));

  try {
    await runTransaction(database, async (transaction) => {
      const goalSnap = await transaction.get(goalRef);
      if (!goalSnap.exists()) throw new Error('Goal not found.');
      const goal = goalSnap.data() as SavingsGoal;
      const current = Number(goal.currentMinor || 0);
      const next = kind === 'contribution' ? current + absAmount : Math.max(0, current - absAmount);
      const completedAt = next >= goal.targetMinor ? goal.completedAt || new Date().toISOString() : '';

      transaction.update(goalRef, {
        currentMinor: next,
        completedAt,
        updatedAt: serverTimestamp(),
      });

      transaction.set(
        logRef,
        stripUndefined({
          uid,
          goalId,
          kind,
          amountMinor: absAmount,
          note: note?.trim().slice(0, 200) || undefined,
          date: date.slice(0, 10),
          createdAt: serverTimestamp(),
        })
      );
    });

    return {
      id: logId,
      uid,
      goalId,
      kind,
      amountMinor: absAmount,
      note,
      date,
      createdAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/goalLogs/${logId}`, auth);
  }
}

// ---------- Recurring Payments ----------

export async function createRecurringDoc(
  uid: string,
  input: Omit<RecurringPayment, 'id' | 'uid' | 'createdAt' | 'updatedAt'>
): Promise<RecurringPayment> {
  const database = assertDb();
  const id = generateCleanId('rec');
  try {
    await setDoc(
      doc(database, 'users', uid, 'recurring', id),
      stripUndefined({
        uid,
        title: input.title.trim().slice(0, 100),
        type: input.type,
        kind: input.kind,
        amountMinor: Math.max(1, Math.round(input.amountMinor)),
        frequency: input.frequency,
        intervalDays: input.frequency === 'custom' ? Math.max(1, Math.round(input.intervalDays || 30)) : undefined,
        categoryId: input.categoryId || undefined,
        accountId: input.accountId,
        nextRunDate: input.nextRunDate.slice(0, 10),
        lastRunDate: input.lastRunDate || undefined,
        active: Boolean(input.active),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    const now = new Date().toISOString();
    return { ...input, id, uid, createdAt: now, updatedAt: now };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${uid}/recurring/${id}`, auth);
  }
}

export async function updateRecurringDoc(
  uid: string,
  recurringId: string,
  patch: Partial<Omit<RecurringPayment, 'id' | 'uid' | 'createdAt' | 'updatedAt'>>
): Promise<void> {
  const database = assertDb();
  try {
    await updateDoc(
      doc(database, 'users', uid, 'recurring', recurringId),
      stripUndefined({ ...patch, updatedAt: serverTimestamp() })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/recurring/${recurringId}`, auth);
  }
}

export async function deleteRecurringDoc(uid: string, recurringId: string): Promise<void> {
  const database = assertDb();
  try {
    await deleteDoc(doc(database, 'users', uid, 'recurring', recurringId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/recurring/${recurringId}`, auth);
  }
}

export function computeNextRecurringDate(currentYmd: string, freq: RecurringPayment['frequency'], intervalDays?: number): string {
  const [y, m, d] = currentYmd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (freq === 'daily') dt.setUTCDate(dt.getUTCDate() + 1);
  else if (freq === 'weekly') dt.setUTCDate(dt.getUTCDate() + 7);
  else if (freq === 'monthly') dt.setUTCMonth(dt.getUTCMonth() + 1);
  else if (freq === 'yearly') dt.setUTCFullYear(dt.getUTCFullYear() + 1);
  else dt.setUTCDate(dt.getUTCDate() + Math.max(1, intervalDays || 30));
  return dt.toISOString().slice(0, 10);
}

/**
 * Idempotent due recurring payment execution (mirrors Cloud Function logic for instant catch-up).
 */
export async function executeRecurringInstance(uid: string, rec: RecurringPayment): Promise<boolean> {
  const database = assertDb();
  const idempotencyKey = `rec_${rec.id}_${rec.nextRunDate}`.replace(/[^a-zA-Z0-9_-]/g, '');
  const txRef = doc(database, 'users', uid, 'transactions', idempotencyKey);
  const recRef = doc(database, 'users', uid, 'recurring', rec.id);
  const accRef = doc(database, 'users', uid, 'accounts', rec.accountId);

  try {
    let executed = false;
    await runTransaction(database, async (transaction) => {
      const existingTx = await transaction.get(txRef);
      if (existingTx.exists()) return;

      const accSnap = await transaction.get(accRef);
      if (!accSnap.exists()) return;

      const bal = Number(accSnap.data()?.currentBalanceMinor || 0);
      const delta = rec.type === 'income' ? rec.amountMinor : -rec.amountMinor;

      transaction.set(
        txRef,
        stripUndefined({
          uid,
          type: rec.type,
          title: rec.title.slice(0, 120),
          amountMinor: rec.amountMinor,
          categoryId: rec.categoryId || undefined,
          accountId: rec.accountId,
          date: rec.nextRunDate,
          time: '09:00',
          merchant: rec.title.slice(0, 100),
          paymentMethod: 'Scheduled Recurring',
          notes: `Recurring ${rec.kind} execution`,
          tags: ['recurring', rec.kind],
          idempotencyKey,
          recurringId: rec.id,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      transaction.update(accRef, {
        currentBalanceMinor: bal + delta,
        updatedAt: serverTimestamp(),
      });

      const nextDate = computeNextRecurringDate(rec.nextRunDate, rec.frequency, rec.intervalDays);
      transaction.update(recRef, {
        lastRunDate: rec.nextRunDate,
        nextRunDate: nextDate,
        updatedAt: serverTimestamp(),
      });

      executed = true;
    });
    return executed;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/recurring/${rec.id}`, auth);
  }
}

// ---------- Assets & Liabilities ----------

export async function createAssetDoc(
  uid: string,
  input: Omit<Asset, 'id' | 'uid' | 'createdAt' | 'updatedAt'>
): Promise<Asset> {
  const database = assertDb();
  const id = generateCleanId('ast');
  try {
    await setDoc(doc(database, 'users', uid, 'assets', id), {
      uid,
      name: input.name.trim().slice(0, 100),
      category: input.category.trim().slice(0, 60),
      valueMinor: Math.max(0, Math.round(input.valueMinor)),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const now = new Date().toISOString();
    return { ...input, id, uid, createdAt: now, updatedAt: now };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${uid}/assets/${id}`, auth);
  }
}

export async function deleteAssetDoc(uid: string, assetId: string): Promise<void> {
  const database = assertDb();
  try {
    await deleteDoc(doc(database, 'users', uid, 'assets', assetId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/assets/${assetId}`, auth);
  }
}

export async function createLiabilityDoc(
  uid: string,
  input: Omit<Liability, 'id' | 'uid' | 'createdAt' | 'updatedAt'>
): Promise<Liability> {
  const database = assertDb();
  const id = generateCleanId('lia');
  try {
    await setDoc(
      doc(database, 'users', uid, 'liabilities', id),
      stripUndefined({
        uid,
        name: input.name.trim().slice(0, 100),
        category: input.category.trim().slice(0, 60),
        balanceMinor: Math.max(0, Math.round(input.balanceMinor)),
        aprBps: input.aprBps !== undefined ? Math.max(0, Math.round(input.aprBps)) : undefined,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    const now = new Date().toISOString();
    return { ...input, id, uid, createdAt: now, updatedAt: now };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${uid}/liabilities/${id}`, auth);
  }
}

export async function deleteLiabilityDoc(uid: string, liabilityId: string): Promise<void> {
  const database = assertDb();
  try {
    await deleteDoc(doc(database, 'users', uid, 'liabilities', liabilityId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/liabilities/${liabilityId}`, auth);
  }
}

// ---------- Notifications ----------

export async function createNotificationDoc(
  uid: string,
  input: Omit<AppNotification, 'id' | 'uid' | 'createdAt'>
): Promise<AppNotification> {
  const database = assertDb();
  const id = generateCleanId('ntf');
  try {
    await setDoc(doc(database, 'users', uid, 'notifications', id), {
      uid,
      kind: input.kind,
      title: input.title.trim().slice(0, 120),
      message: input.message.trim().slice(0, 400),
      read: Boolean(input.read),
      createdAt: serverTimestamp(),
    });
    return { ...input, id, uid, createdAt: new Date().toISOString() };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${uid}/notifications/${id}`, auth);
  }
}

export async function markNotificationRead(uid: string, notifId: string, read = true): Promise<void> {
  const database = assertDb();
  try {
    await updateDoc(doc(database, 'users', uid, 'notifications', notifId), { read });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/notifications/${notifId}`, auth);
  }
}

export async function markAllNotificationsRead(uid: string, notifIds: string[]): Promise<void> {
  const database = assertDb();
  const batch = writeBatch(database);
  for (const id of notifIds.slice(0, 200)) {
    batch.update(doc(database, 'users', uid, 'notifications', id), { read: true });
  }
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/notifications`, auth);
  }
}

export async function deleteNotificationDoc(uid: string, notifId: string): Promise<void> {
  const database = assertDb();
  try {
    await deleteDoc(doc(database, 'users', uid, 'notifications', notifId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/notifications/${notifId}`, auth);
  }
}

// ---------- Scenarios ----------

export async function createScenarioDoc(
  uid: string,
  input: Omit<Scenario, 'id' | 'uid' | 'createdAt' | 'updatedAt'>
): Promise<Scenario> {
  const database = assertDb();
  const id = generateCleanId('scn');
  try {
    await setDoc(doc(database, 'users', uid, 'scenarios', id), {
      uid,
      name: input.name.trim().slice(0, 100),
      extraMonthlySaveMinor: Math.round(input.extraMonthlySaveMinor),
      expenseDeltaMinor: Math.round(input.expenseDeltaMinor),
      annualReturnBps: Math.max(0, Math.min(10000, Math.round(input.annualReturnBps))),
      horizonMonths: Math.max(1, Math.min(600, Math.round(input.horizonMonths))),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const now = new Date().toISOString();
    return { ...input, id, uid, createdAt: now, updatedAt: now };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${uid}/scenarios/${id}`, auth);
  }
}

export async function deleteScenarioDoc(uid: string, scenarioId: string): Promise<void> {
  const database = assertDb();
  try {
    await deleteDoc(doc(database, 'users', uid, 'scenarios', scenarioId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/scenarios/${scenarioId}`, auth);
  }
}

// ---------- Global Branding Configuration & Brand Assets ----------

export type BrandAssetField =
  | 'logoUrl'
  | 'lightLogoUrl'
  | 'darkLogoUrl'
  | 'faviconUrl'
  | 'appIconUrl'
  | 'loginLogoUrl'
  | 'loginBgUrl';

const BRAND_ASSET_PREFIX = 'brand-asset://';

async function resolveBrandAssetRef(val?: string): Promise<string | undefined> {
  if (!val) return undefined;
  if (!val.startsWith(BRAND_ASSET_PREFIX)) return val;
  const assetKey = val.slice(BRAND_ASSET_PREFIX.length).replace(/[^a-zA-Z0-9_-]/g, '');
  if (!assetKey || !db) return undefined;
  try {
    const snap = await getDoc(doc(db, 'brandAssets', assetKey));
    if (snap.exists()) {
      const dataUrl = snap.data()?.dataUrl;
      if (typeof dataUrl === 'string' && dataUrl.startsWith('data:image/')) {
        return dataUrl;
      }
    }
  } catch {
    // Fallback cleanly if asset cannot be read
  }
  return undefined;
}

export async function fetchGlobalBranding(): Promise<BrandingConfig | null> {
  const database = assertDb();
  try {
    const snap = await getDoc(doc(database, 'appConfig', 'branding'));
    if (!snap.exists()) return null;
    const d = snap.data() as Record<string, unknown>;
    const authBranding = (d.authBranding as Record<string, unknown> | undefined) || {};

    const [
      logoUrl,
      lightLogoUrl,
      darkLogoUrl,
      faviconUrl,
      appIconUrl,
      loginLogoUrl,
      loginBgUrl,
    ] = await Promise.all([
      resolveBrandAssetRef(typeof d.logoUrl === 'string' ? d.logoUrl : undefined),
      resolveBrandAssetRef(typeof d.lightLogoUrl === 'string' ? d.lightLogoUrl : undefined),
      resolveBrandAssetRef(typeof d.darkLogoUrl === 'string' ? d.darkLogoUrl : undefined),
      resolveBrandAssetRef(typeof d.faviconUrl === 'string' ? d.faviconUrl : undefined),
      resolveBrandAssetRef(typeof d.appIconUrl === 'string' ? d.appIconUrl : undefined),
      resolveBrandAssetRef(typeof authBranding.loginLogoUrl === 'string' ? authBranding.loginLogoUrl : undefined),
      resolveBrandAssetRef(typeof authBranding.loginBgUrl === 'string' ? authBranding.loginBgUrl : undefined),
    ]);

    return {
      ...d,
      logoUrl,
      lightLogoUrl,
      darkLogoUrl,
      faviconUrl,
      appIconUrl,
      authBranding: {
        ...authBranding,
        loginLogoUrl,
        loginBgUrl,
      },
      updatedAt: toIso(d.updatedAt),
    } as BrandingConfig;
  } catch {
    return null;
  }
}

async function persistBrandAssetIfDataUrl(
  database: ReturnType<typeof assertDb>,
  field: BrandAssetField,
  value: string | undefined,
  updatedByUid: string
): Promise<string | undefined> {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (!trimmed.startsWith('data:image/')) {
    return trimmed.slice(0, 600);
  }
  const match = trimmed.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,/);
  if (!match) {
    throw new Error(`Invalid inline image format for ${field}.`);
  }
  if (trimmed.length > 440000) {
    throw new Error(`Compressed image for ${field} exceeds 440 KB limit.`);
  }
  const assetKey = `brand_${field}`.replace(/[^a-zA-Z0-9_-]/g, '');
  await setDoc(doc(database, 'brandAssets', assetKey), {
    assetKey,
    contentType: match[1].slice(0, 64),
    dataUrl: trimmed,
    updatedBy: updatedByUid,
    updatedAt: serverTimestamp(),
  });
  return `${BRAND_ASSET_PREFIX}${assetKey}`;
}

export async function saveGlobalBranding(config: BrandingConfig, updatedByUid: string): Promise<void> {
  const database = assertDb();
  try {
    const [
      logoUrl,
      lightLogoUrl,
      darkLogoUrl,
      faviconUrl,
      appIconUrl,
      loginLogoUrl,
      loginBgUrl,
    ] = await Promise.all([
      persistBrandAssetIfDataUrl(database, 'logoUrl', config.logoUrl, updatedByUid),
      persistBrandAssetIfDataUrl(database, 'lightLogoUrl', config.lightLogoUrl, updatedByUid),
      persistBrandAssetIfDataUrl(database, 'darkLogoUrl', config.darkLogoUrl, updatedByUid),
      persistBrandAssetIfDataUrl(database, 'faviconUrl', config.faviconUrl, updatedByUid),
      persistBrandAssetIfDataUrl(database, 'appIconUrl', config.appIconUrl, updatedByUid),
      persistBrandAssetIfDataUrl(database, 'loginLogoUrl', config.authBranding?.loginLogoUrl, updatedByUid),
      persistBrandAssetIfDataUrl(database, 'loginBgUrl', config.authBranding?.loginBgUrl, updatedByUid),
    ]);

    const payload = stripUndefined({
      appName: config.appName.trim().slice(0, 60),
      shortName: config.shortName.trim().slice(0, 20),
      tagline: config.tagline.trim().slice(0, 140),
      logoUrl,
      lightLogoUrl,
      darkLogoUrl,
      faviconUrl,
      appIconUrl,
      colors: config.colors,
      typography: config.typography,
      layout: config.layout,
      authBranding: stripUndefined({
        ...config.authBranding,
        loginLogoUrl,
        loginBgUrl,
      }),
      updatedBy: updatedByUid,
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(database, 'appConfig', 'branding'), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'appConfig/branding', auth);
  }
}

// ---------- Firebase Storage & Brand Asset Uploads ----------

const ALLOWED_IMAGE_MIME = [
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/svg+xml',
  'image/x-icon',
  'image/vnd.microsoft.icon',
  'image/gif',
  'image/avif',
];
const ALLOWED_IMAGE_EXT = /\.(png|jpe?g|webp|svg|ico|gif|avif)$/i;
const ALLOWED_RECEIPT_MIME = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'application/pdf'];

function inferImageMimeType(file: File): string {
  if (file.type && ALLOWED_IMAGE_MIME.includes(file.type)) {
    return file.type;
  }
  const name = file.name.toLowerCase();
  if (name.endsWith('.png')) return 'image/png';
  if (name.endsWith('.jpg') || name.endsWith('.jpeg')) return 'image/jpeg';
  if (name.endsWith('.webp')) return 'image/webp';
  if (name.endsWith('.svg')) return 'image/svg+xml';
  if (name.endsWith('.ico')) return 'image/x-icon';
  if (name.endsWith('.gif')) return 'image/gif';
  if (name.endsWith('.avif')) return 'image/avif';
  return file.type || '';
}

export async function uploadValidatedStorageFile(
  file: File,
  destinationPath: string,
  kind: 'image' | 'receipt'
): Promise<string> {
  if (!storage) throw new Error('Firebase Storage is not configured.');
  const maxSize = kind === 'receipt' ? 5 * 1024 * 1024 : 2 * 1024 * 1024;
  if (file.size > maxSize) {
    throw new Error(`File exceeds maximum allowed size (${kind === 'receipt' ? '5 MB' : '2 MB'}).`);
  }

  let contentType = file.type;
  if (kind === 'receipt') {
    if (!ALLOWED_RECEIPT_MIME.includes(file.type)) {
      throw new Error('Unsupported file format.');
    }
  } else {
    contentType = inferImageMimeType(file);
    if (!ALLOWED_IMAGE_MIME.includes(contentType) && !ALLOWED_IMAGE_EXT.test(file.name)) {
      throw new Error('Unsupported image format. Use PNG, JPG, WebP, SVG, or ICO.');
    }
  }

  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
  const storageRef = ref(storage, `${destinationPath}/${Date.now()}_${safeName}`);
  await uploadBytes(storageRef, file, { contentType: contentType || 'image/png' });
  return getDownloadURL(storageRef);
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });
}

async function compressBrandImageToDataUrl(file: File, field: BrandAssetField): Promise<string> {
  const mime = inferImageMimeType(file);
  if (mime === 'image/svg+xml') {
    const text = await file.text();
    const bytes = new TextEncoder().encode(text);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    const svgDataUrl = `data:image/svg+xml;base64,${btoa(binary)}`;
    if (svgDataUrl.length <= 420000) return svgDataUrl;
    throw new Error('SVG file is too large. Keep SVG under 300 KB.');
  }

  if (mime === 'image/x-icon' || mime === 'image/vnd.microsoft.icon') {
    const raw = await readFileAsDataUrl(file);
    if (raw.length <= 420000) {
      return raw.replace(/^data:image\/vnd\.microsoft\.icon;base64,/, 'data:image/x-icon;base64,');
    }
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Selected file could not be decoded as an image.'));
      el.src = objectUrl;
    });

    const maxDim =
      field === 'faviconUrl'
        ? 64
        : field === 'loginBgUrl'
          ? 1280
          : 512;

    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(1, Math.round((img.naturalWidth || maxDim) * scale));
    const height = Math.max(1, Math.round((img.naturalHeight || maxDim) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas image processor is unavailable.');
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    if (field === 'loginBgUrl') {
      let dataUrl = canvas.toDataURL('image/webp', 0.82);
      if (!dataUrl.startsWith('data:image/webp')) {
        dataUrl = canvas.toDataURL('image/jpeg', 0.84);
      }
      if (dataUrl.length > 420000) {
        dataUrl = canvas.toDataURL('image/jpeg', 0.65);
      }
      if (dataUrl.length <= 420000) return dataUrl;
    } else {
      let dataUrl = canvas.toDataURL('image/png');
      if (dataUrl.length > 320000) {
        dataUrl = canvas.toDataURL('image/webp', 0.88);
      }
      if (dataUrl.length > 420000) {
        dataUrl = canvas.toDataURL('image/jpeg', 0.82);
      }
      if (dataUrl.length <= 420000) return dataUrl;
    }

    throw new Error('Image remains too large after compression. Please use a smaller image.');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function uploadBrandAssetWithFallback(
  file: File,
  field: BrandAssetField
): Promise<{ url: string; mode: 'storage' | 'firestore' }> {
  const mime = inferImageMimeType(file);
  if (!ALLOWED_IMAGE_MIME.includes(mime) && !ALLOWED_IMAGE_EXT.test(file.name)) {
    throw new Error('Unsupported image format. Please select PNG, JPG, WebP, SVG, or ICO.');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Image exceeds 5 MB maximum upload limit.');
  }

  // Try Firebase Storage first if <= 2MB, with an 8s timeout so blocked Storage/CORS never hangs UI
  if (storage && file.size <= 2 * 1024 * 1024) {
    try {
      const storagePromise = uploadValidatedStorageFile(file, 'branding', 'image');
      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Storage upload timed out')), 8000)
      );
      const url = await Promise.race([storagePromise, timeoutPromise]);
      return { url, mode: 'storage' };
    } catch {
      // Fallback seamlessly to compressed Firestore brandAssets persistence
    }
  }

  const dataUrl = await compressBrandImageToDataUrl(file, field);
  return { url: dataUrl, mode: 'firestore' };
}

// ---------- User Data Wipe (for account deletion or full backup restore) ----------

export async function wipeUserSubcollections(uid: string): Promise<void> {
  const database = assertDb();
  const subcollections = [
    'transactions',
    'accounts',
    'categories',
    'budgets',
    'goals',
    'goalLogs',
    'recurring',
    'assets',
    'liabilities',
    'notifications',
    'scenarios',
    'preferences',
  ];

  for (const sub of subcollections) {
    const q = query(collection(database, 'users', uid, sub), where('uid', '==', uid), limit(300));
    const snap = await getDocs(q);
    if (snap.empty) continue;
    const batch = writeBatch(database);
    for (const d of snap.docs) {
      batch.delete(d.ref);
    }
    await batch.commit();
  }
}
