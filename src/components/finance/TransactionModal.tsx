import React, { useEffect, useState } from 'react';
import { format } from 'date-fns';
import { X, Upload, ShieldAlert } from 'lucide-react';
import { useAuth } from '../../providers/AuthProvider';
import { useFinanceData } from '../../providers/FinanceDataProvider';
import { useToast } from '../ui/Toast';
import type { Transaction, TransactionType } from '../../types/finance';
import { fromMinorUnits, toMinorUnits } from '../../utils/money';
import { uploadValidatedStorageFile } from '../../services/firestoreService';

interface TransactionModalProps {
  open: boolean;
  onClose: () => void;
  editing?: Transaction | null;
  defaultType?: TransactionType;
}

export const TransactionModal: React.FC<TransactionModalProps> = ({
  open,
  onClose,
  editing,
  defaultType = 'expense',
}) => {
  const { firebaseUser } = useAuth();
  const { accounts, categories, preferences, formatAmount, addTransaction, editTransaction } = useFinanceData();
  const { pushToast } = useToast();

  const activeAccounts = accounts.filter((a) => !a.isArchived);

  const [type, setType] = useState<TransactionType>(editing?.type || defaultType);
  const [title, setTitle] = useState(editing?.title || '');
  const [amountInput, setAmountInput] = useState(
    editing ? String(fromMinorUnits(editing.amountMinor, preferences.currency)) : ''
  );
  const [accountId, setAccountId] = useState(editing?.accountId || activeAccounts[0]?.id || '');
  const [toAccountId, setToAccountId] = useState(editing?.toAccountId || activeAccounts[1]?.id || '');
  const [categoryId, setCategoryId] = useState(editing?.categoryId || '');
  const [date, setDate] = useState(editing?.date || format(new Date(), 'yyyy-MM-dd'));
  const [time, setTime] = useState(editing?.time || format(new Date(), 'HH:mm'));
  const [merchant, setMerchant] = useState(editing?.merchant || '');
  const [paymentMethod, setPaymentMethod] = useState(editing?.paymentMethod || 'UPI / Bank');
  const [notes, setNotes] = useState(editing?.notes || '');
  const [tagsText, setTagsText] = useState(editing?.tags?.join(', ') || '');
  const [receiptUrl, setReceiptUrl] = useState(editing?.receiptUrl || '');
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [frictionAcknowledged, setFrictionAcknowledged] = useState(false);

  useEffect(() => {
    if (!accountId && activeAccounts[0]) setAccountId(activeAccounts[0].id);
    if (!toAccountId && activeAccounts[1]) setToAccountId(activeAccounts[1].id);
  }, [activeAccounts, accountId, toAccountId]);

  if (!open) return null;

  const amountMinor = toMinorUnits(amountInput, preferences.currency);
  const triggersFriction =
    !editing &&
    type === 'expense' &&
    preferences.frictionThresholdMinor > 0 &&
    amountMinor >= preferences.frictionThresholdMinor;

  const filteredCategories = categories.filter((c) => {
    if (type === 'income' || type === 'refund') return c.kind === 'income' || c.kind === 'both';
    if (type === 'expense') return c.kind === 'expense' || c.kind === 'both';
    return true;
  });

  const handleReceiptUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !firebaseUser) return;
    setUploading(true);
    try {
      const url = await uploadValidatedStorageFile(file, `users/${firebaseUser.uid}/receipts`, 'receipt');
      setReceiptUrl(url);
      pushToast({ kind: 'success', title: 'Receipt attached' });
    } catch (err) {
      pushToast({
        kind: 'error',
        title: 'Receipt upload failed',
        message: err instanceof Error ? err.message : 'Check Storage configuration.',
      });
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      pushToast({ kind: 'error', title: 'Title required' });
      return;
    }
    if (amountMinor <= 0) {
      pushToast({ kind: 'error', title: 'Amount must be greater than zero' });
      return;
    }
    if (!accountId) {
      pushToast({ kind: 'error', title: 'Create an account first' });
      return;
    }
    if (type === 'transfer' && (!toAccountId || toAccountId === accountId)) {
      pushToast({ kind: 'error', title: 'Select a different destination account for transfer' });
      return;
    }
    if (triggersFriction && !frictionAcknowledged) {
      setFrictionAcknowledged(true);
      return;
    }

    setSaving(true);
    try {
      const tags = tagsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 12);

      const payload = {
        type,
        title: title.trim(),
        amountMinor,
        accountId,
        toAccountId: type === 'transfer' ? toAccountId : undefined,
        categoryId: type === 'transfer' ? undefined : categoryId || undefined,
        date,
        time,
        merchant: merchant.trim() || undefined,
        paymentMethod: paymentMethod.trim() || undefined,
        notes: notes.trim() || undefined,
        tags: tags.length > 0 ? tags : undefined,
        receiptUrl: receiptUrl || undefined,
      };

      if (editing) {
        await editTransaction(editing.id, payload);
        pushToast({ kind: 'success', title: 'Transaction updated' });
      } else {
        await addTransaction(payload);
        pushToast({ kind: 'success', title: 'Transaction recorded' });
      }
      onClose();
    } catch (err) {
      pushToast({
        kind: 'error',
        title: 'Failed to save transaction',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm overflow-y-auto"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-lg rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] p-6 shadow-2xl my-auto">
        <div className="flex items-center justify-between pb-4 border-b border-white/10">
          <h2 className="font-display text-lg font-semibold">
            {editing ? 'Edit Transaction' : 'Record Transaction'}
          </h2>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[var(--brand-text-muted)] hover:bg-white/5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {/* Type segmented tabs */}
          <div className="grid grid-cols-4 gap-1 rounded-xl bg-black/25 p-1 border border-white/5">
            {(['expense', 'income', 'transfer', 'refund'] as TransactionType[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setType(t)}
                className={`rounded-lg py-2 text-xs font-medium capitalize transition-colors whitespace-nowrap ${
                  type === t
                    ? 'bg-[var(--brand-primary)] text-white'
                    : 'text-[var(--brand-text-muted)] hover:text-[var(--brand-text)]'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[var(--brand-text-muted)]">Title</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={type === 'transfer' ? 'Transfer to Savings' : 'Groceries, Rent, Salary...'}
                className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3.5 py-2 text-sm text-[var(--brand-text)]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--brand-text-muted)]">
                Amount ({preferences.currency})
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={amountInput}
                onChange={(e) => {
                  setAmountInput(e.target.value);
                  setFrictionAcknowledged(false);
                }}
                placeholder="0.00"
                className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3.5 py-2 font-mono-num text-sm text-[var(--brand-text)]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--brand-text-muted)]">
                {type === 'transfer' ? 'From Account' : 'Account'}
              </label>
              <select
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-white/10 bg-[var(--brand-surface)] px-3 py-2 text-sm text-[var(--brand-text)]"
              >
                {activeAccounts.length === 0 && <option value="">No active accounts</option>}
                {activeAccounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>

            {type === 'transfer' ? (
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[var(--brand-text-muted)]">To Account</label>
                <select
                  value={toAccountId}
                  onChange={(e) => setToAccountId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-[var(--brand-surface)] px-3 py-2 text-sm text-[var(--brand-text)]"
                >
                  {activeAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-medium text-[var(--brand-text-muted)]">Category</label>
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-[var(--brand-surface)] px-3 py-2 text-sm text-[var(--brand-text)]"
                >
                  <option value="">Uncategorized</option>
                  {filteredCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-[var(--brand-text-muted)]">Payment Method</label>
              <input
                type="text"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                placeholder="UPI, Card, NEFT..."
                className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3.5 py-2 text-sm text-[var(--brand-text)]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--brand-text-muted)]">Date</label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3.5 py-2 font-mono-num text-sm text-[var(--brand-text)]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--brand-text-muted)]">Time</label>
              <input
                type="time"
                required
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3.5 py-2 font-mono-num text-sm text-[var(--brand-text)]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--brand-text-muted)]">Merchant / Counterparty</label>
              <input
                type="text"
                value={merchant}
                onChange={(e) => setMerchant(e.target.value)}
                placeholder="Optional merchant"
                className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3.5 py-2 text-sm text-[var(--brand-text)]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--brand-text-muted)]">Tags (comma separated)</label>
              <input
                type="text"
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
                placeholder="work, tax, essential"
                className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3.5 py-2 text-sm text-[var(--brand-text)]"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[var(--brand-text-muted)]">Notes</label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Additional context..."
                className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3.5 py-2 text-sm text-[var(--brand-text)]"
              />
            </div>

            <div className="sm:col-span-2 flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/15 px-3.5 py-2.5">
              <div className="min-w-0">
                <p className="text-xs font-medium">Receipt Attachment</p>
                <p className="truncate text-[11px] text-[var(--brand-text-muted)]">
                  {receiptUrl ? 'Receipt attached' : 'PNG, JPG, WebP, or PDF up to 5MB'}
                </p>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-xs font-medium hover:bg-white/5 shrink-0">
                <Upload className="h-3.5 w-3.5" />
                {uploading ? 'Uploading...' : 'Attach'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,application/pdf"
                  onChange={handleReceiptUpload}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {/* Optional Spending Friction Advisory */}
          {triggersFriction && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200">
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                <div>
                  <p className="font-semibold">Spending Friction Advisory</p>
                  <p className="mt-0.5 text-amber-200/80">
                    This expense ({formatAmount(amountMinor)}) exceeds your {formatAmount(preferences.frictionThresholdMinor)} threshold. Suggested cooling-off window: {preferences.frictionCoolingHours} hours. Click save again to proceed immediately.
                  </p>
                </div>
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-white/10 px-4 py-2 text-sm font-medium hover:bg-white/5 whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || uploading}
              className="rounded-xl bg-[var(--brand-primary)] px-5 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
            >
              {saving
                ? 'Saving...'
                : triggersFriction && !frictionAcknowledged
                ? 'Confirm & Proceed'
                : editing
                ? 'Save Changes'
                : 'Save Entry'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
