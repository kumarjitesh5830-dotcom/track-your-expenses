import React, { useMemo, useState } from 'react';
import { Plus, ArrowRightLeft, Pencil, Trash2, Building2 } from 'lucide-react';
import { useFinanceData } from '../providers/FinanceDataProvider';
import { useToast } from '../components/ui/Toast';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { TransactionModal } from '../components/finance/TransactionModal';
import type { Account, AccountType, CurrencyCode } from '../types/finance';
import { CURRENCY_META, fromMinorUnits, safeSum, toMinorUnits } from '../utils/money';

const ACCOUNT_TYPES: Array<{ value: AccountType; label: string }> = [
  { value: 'bank', label: 'Bank Account' },
  { value: 'savings', label: 'Savings Account' },
  { value: 'cash', label: 'Cash' },
  { value: 'credit_card', label: 'Credit Card' },
  { value: 'debit_card', label: 'Debit Card' },
  { value: 'digital_wallet', label: 'Digital Wallet' },
  { value: 'investment', label: 'Investment' },
  { value: 'custom', label: 'Custom' },
];

export const AccountsPage: React.FC = () => {
  const {
    accounts,
    transactions,
    assets,
    liabilities,
    preferences,
    totalBalanceMinor,
    netWorthMinor,
    formatAmount,
    addAccount,
    editAccount,
    removeAccount,
    addAsset,
    removeAsset,
    addLiability,
    removeLiability,
  } = useFinanceData();
  const { pushToast } = useToast();

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Account | null>(null);
  const [transferOpen, setTransferOpen] = useState(false);
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Account | null>(null);

  const [name, setName] = useState('');
  const [type, setType] = useState<AccountType>('bank');
  const [currency, setCurrency] = useState<CurrencyCode>(preferences.currency);
  const [openingInput, setOpeningInput] = useState('0');
  const [institution, setInstitution] = useState('');
  const [lastFour, setLastFour] = useState('');
  const [color, setColor] = useState('#7C3AED');

  // Assets & Liabilities inputs
  const [assetName, setAssetName] = useState('');
  const [assetCat, setAssetCat] = useState('Equity / Mutual Funds');
  const [assetVal, setAssetVal] = useState('');
  const [liabName, setLiabName] = useState('');
  const [liabCat, setLiabCat] = useState('Loan');
  const [liabVal, setLiabVal] = useState('');

  const openCreate = () => {
    setEditing(null);
    setName('');
    setType('bank');
    setCurrency(preferences.currency);
    setOpeningInput('0');
    setInstitution('');
    setLastFour('');
    setColor('#7C3AED');
    setFormOpen(true);
  };

  const openEdit = (acc: Account) => {
    setEditing(acc);
    setName(acc.name);
    setType(acc.type);
    setCurrency(acc.currency);
    setOpeningInput(String(fromMinorUnits(acc.openingBalanceMinor, acc.currency)));
    setInstitution(acc.institution || '');
    setLastFour(acc.lastFour || '');
    setColor(acc.color || '#7C3AED');
    setFormOpen(true);
  };

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const openingMinor = toMinorUnits(openingInput || '0', currency);
    try {
      if (editing) {
        const diff = openingMinor - editing.openingBalanceMinor;
        await editAccount(editing.id, {
          name: name.trim(),
          type,
          currency,
          openingBalanceMinor: openingMinor,
          currentBalanceMinor: editing.currentBalanceMinor + diff,
          institution: institution.trim() || undefined,
          lastFour: lastFour.trim() || undefined,
          color,
        });
        pushToast({ kind: 'success', title: 'Account updated' });
      } else {
        await addAccount({
          name: name.trim(),
          type,
          currency,
          openingBalanceMinor: openingMinor,
          currentBalanceMinor: openingMinor,
          institution: institution.trim() || undefined,
          lastFour: lastFour.trim() || undefined,
          color,
          isArchived: false,
        });
        pushToast({ kind: 'success', title: 'Account created' });
      }
      setFormOpen(false);
    } catch (err) {
      pushToast({ kind: 'error', title: 'Save failed', message: err instanceof Error ? err.message : '' });
    }
  };

  const selectedAccount = useMemo(
    () => accounts.find((a) => a.id === selectedAccountId) || null,
    [accounts, selectedAccountId]
  );

  const selectedAccountTxs = useMemo(
    () =>
      selectedAccountId
        ? transactions.filter((t) => t.accountId === selectedAccountId || t.toAccountId === selectedAccountId)
        : [],
    [transactions, selectedAccountId]
  );

  const selectedAccountReport = useMemo(() => {
    if (!selectedAccount) return null;
    const inflows = safeSum(
      selectedAccountTxs
        .filter((t) => (t.type === 'income' || t.type === 'refund') && t.accountId === selectedAccount.id)
        .map((t) => t.amountMinor)
    );
    const outflows = safeSum(
      selectedAccountTxs
        .filter((t) => t.type === 'expense' && t.accountId === selectedAccount.id)
        .map((t) => t.amountMinor)
    );
    return { inflows, outflows };
  }, [selectedAccount, selectedAccountTxs]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold">Accounts & Net Worth</h2>
          <p className="font-mono-num text-xs text-[var(--brand-text-muted)]">
            Liquid Accounts: {formatAmount(totalBalanceMinor)} · Net Worth: {formatAmount(netWorthMinor)}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setTransferOpen(true)}
            disabled={accounts.length < 2}
            className="inline-flex items-center gap-1.5 rounded-xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] px-3.5 py-2 text-xs font-medium hover:bg-white/5 disabled:opacity-40 whitespace-nowrap"
          >
            <ArrowRightLeft className="h-3.5 w-3.5" />
            Transfer Funds
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--brand-primary)] px-4 py-2 text-xs font-medium text-white hover:opacity-90 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Account
          </button>
        </div>
      </div>

      {/* Accounts Grid */}
      {accounts.length === 0 ? (
        <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] p-12 text-center">
          <p className="text-sm font-medium">No accounts configured yet</p>
          <p className="mt-1 text-xs text-[var(--brand-text-muted)]">
            Add your bank accounts, wallets, credit cards, or investment accounts.
          </p>
          <button
            type="button"
            onClick={openCreate}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[var(--brand-primary)] px-4 py-2 text-xs font-medium text-white"
          >
            <Plus className="h-3.5 w-3.5" />
            Create First Account
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {accounts.map((acc) => (
            <div
              key={acc.id}
              onClick={() => setSelectedAccountId(acc.id)}
              className={`cursor-pointer rounded-2xl border bg-[var(--brand-surface)] p-5 transition-colors ${
                selectedAccountId === acc.id
                  ? 'border-[var(--brand-primary)]'
                  : 'border-black/10 dark:border-white/10 hover:border-white/25'
              }`}
            >
              <div className="flex items-start justify-between">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-sm">{acc.name}</p>
                  <p className="text-xs text-[var(--brand-text-muted)] capitalize">
                    {acc.type.replace('_', ' ')}
                    {acc.institution ? ` · ${acc.institution}` : ''}
                    {acc.lastFour ? ` · ••${acc.lastFour}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    aria-label="Edit account"
                    onClick={() => openEdit(acc)}
                    className="rounded-lg p-1.5 text-[var(--brand-text-muted)] hover:bg-white/10"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Delete account"
                    onClick={() => setDeleteTarget(acc)}
                    className="rounded-lg p-1.5 text-[var(--brand-text-muted)] hover:bg-rose-500/10 hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <p className="mt-5 font-mono-num text-2xl font-semibold tracking-tight">
                {formatAmount(acc.currentBalanceMinor, acc.currency)}
              </p>
              <p className="mt-1 font-mono-num text-[11px] text-[var(--brand-text-muted)]">
                Opening: {formatAmount(acc.openingBalanceMinor, acc.currency)}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Account-Specific History & Report */}
      {selectedAccount && selectedAccountReport && (
        <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
            <div className="flex items-center gap-3">
              <Building2 className="h-5 w-5 text-[var(--brand-accent)]" />
              <div>
                <h3 className="text-base font-semibold">{selectedAccount.name} — Report & History</h3>
                <p className="font-mono-num text-xs text-[var(--brand-text-muted)]">
                  Inflows: {formatAmount(selectedAccountReport.inflows, selectedAccount.currency)} · Outflows:{' '}
                  {formatAmount(selectedAccountReport.outflows, selectedAccount.currency)}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSelectedAccountId(null)}
              className="text-xs text-[var(--brand-text-muted)] hover:text-[var(--brand-text)]"
            >
              Close Report
            </button>
          </div>

          {selectedAccountTxs.length === 0 ? (
            <p className="py-4 text-xs text-[var(--brand-text-muted)]">No transactions recorded on this account yet.</p>
          ) : (
            <div className="divide-y divide-white/5">
              {selectedAccountTxs.slice(0, 12).map((tx) => (
                <div key={tx.id} className="flex items-center justify-between py-2.5 text-xs">
                  <div>
                    <p className="font-medium">{tx.title}</p>
                    <p className="text-[11px] text-[var(--brand-text-muted)]">
                      {tx.date} · {tx.type}
                    </p>
                  </div>
                  <span className="font-mono-num font-medium">
                    {formatAmount(tx.amountMinor, selectedAccount.currency)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Assets & Liabilities Net Worth Ledger */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] p-5 space-y-4">
          <h3 className="text-sm font-semibold">Additional Assets (Property, Equities, Gold)</h3>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const val = toMinorUnits(assetVal, preferences.currency);
              if (!assetName.trim() || val <= 0) return;
              await addAsset({ name: assetName.trim(), category: assetCat, valueMinor: val });
              setAssetName('');
              setAssetVal('');
              pushToast({ kind: 'success', title: 'Asset added' });
            }}
            className="grid grid-cols-1 gap-2 sm:grid-cols-3"
          >
            <input
              type="text"
              placeholder="Asset name"
              value={assetName}
              onChange={(e) => setAssetName(e.target.value)}
              className="rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-xs"
            />
            <input
              type="number"
              step="0.01"
              placeholder="Value"
              value={assetVal}
              onChange={(e) => setAssetVal(e.target.value)}
              className="rounded-xl border border-white/10 bg-black/20 px-3 py-2 font-mono-num text-xs"
            />
            <button
              type="submit"
              className="rounded-xl bg-[var(--brand-primary)] px-3 py-2 text-xs font-medium text-white"
            >
              Add Asset
            </button>
          </form>
          <div className="divide-y divide-white/5">
            {assets.map((a) => (
              <div key={a.id} className="flex items-center justify-between py-2 text-xs">
                <span>
                  {a.name} · <span className="text-[var(--brand-text-muted)]">{a.category}</span>
                </span>
                <div className="flex items-center gap-3">
                  <span className="font-mono-num text-emerald-400">{formatAmount(a.valueMinor)}</span>
                  <button type="button" onClick={() => removeAsset(a.id)} className="text-[var(--brand-text-muted)] hover:text-rose-400">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] p-5 space-y-4">
          <h3 className="text-sm font-semibold">Liabilities (Loans, Mortgages, Dues)</h3>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const val = toMinorUnits(liabVal, preferences.currency);
              if (!liabName.trim() || val <= 0) return;
              await addLiability({ name: liabName.trim(), category: liabCat, balanceMinor: val });
              setLiabName('');
              setLiabVal('');
              pushToast({ kind: 'success', title: 'Liability added' });
            }}
            className="grid grid-cols-1 gap-2 sm:grid-cols-3"
          >
            <input
              type="text"
              placeholder="Liability name"
              value={liabName}
              onChange={(e) => setLiabName(e.target.value)}
              className="rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-xs"
            />
            <input
              type="number"
              step="0.01"
              placeholder="Balance"
              value={liabVal}
              onChange={(e) => setLiabVal(e.target.value)}
              className="rounded-xl border border-white/10 bg-black/20 px-3 py-2 font-mono-num text-xs"
            />
            <button
              type="submit"
              className="rounded-xl bg-[var(--brand-primary)] px-3 py-2 text-xs font-medium text-white"
            >
              Add Liability
            </button>
          </form>
          <div className="divide-y divide-white/5">
            {liabilities.map((l) => (
              <div key={l.id} className="flex items-center justify-between py-2 text-xs">
                <span>
                  {l.name} · <span className="text-[var(--brand-text-muted)]">{l.category}</span>
                </span>
                <div className="flex items-center gap-3">
                  <span className="font-mono-num text-rose-400">{formatAmount(l.balanceMinor)}</span>
                  <button type="button" onClick={() => removeLiability(l.id)} className="text-[var(--brand-text-muted)] hover:text-rose-400">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Add / Edit Account Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[var(--brand-surface)] p-6 shadow-2xl">
            <h3 className="font-display text-lg font-semibold">{editing ? 'Edit Account' : 'Create Account'}</h3>
            <form onSubmit={handleSaveAccount} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs text-[var(--brand-text-muted)]">Account Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="HDFC Savings, Cash, Zerodha..."
                  className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[var(--brand-text-muted)]">Type</label>
                  <select
                    value={type}
                    onChange={(e) => setType(e.target.value as AccountType)}
                    className="mt-1 w-full rounded-xl border border-white/10 bg-[var(--brand-surface)] px-3 py-2 text-sm"
                  >
                    {ACCOUNT_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-[var(--brand-text-muted)]">Currency</label>
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                    className="mt-1 w-full rounded-xl border border-white/10 bg-[var(--brand-surface)] px-3 py-2 text-sm"
                  >
                    {Object.keys(CURRENCY_META).map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[var(--brand-text-muted)]">Opening Balance</label>
                  <input
                    type="number"
                    step="0.01"
                    value={openingInput}
                    onChange={(e) => setOpeningInput(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 font-mono-num text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[var(--brand-text-muted)]">Last 4 Digits</label>
                  <input
                    type="text"
                    maxLength={4}
                    value={lastFour}
                    onChange={(e) => setLastFour(e.target.value)}
                    placeholder="4821"
                    className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 font-mono-num text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-[var(--brand-text-muted)]">Institution</label>
                <input
                  type="text"
                  value={institution}
                  onChange={(e) => setInstitution(e.target.value)}
                  placeholder="Optional bank or provider"
                  className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="rounded-xl border border-white/10 px-4 py-2 text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[var(--brand-primary)] px-4 py-2 text-xs font-medium text-white"
                >
                  {editing ? 'Save Changes' : 'Create Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {transferOpen && (
        <TransactionModal open={transferOpen} defaultType="transfer" onClose={() => setTransferOpen(false)} />
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Account"
        description={`Remove "${deleteTarget?.name}"? Existing transaction records remain in history unless deleted separately.`}
        confirmLabel="Delete Account"
        destructive
        onConfirm={async () => {
          if (deleteTarget) {
            await removeAccount(deleteTarget.id);
            pushToast({ kind: 'success', title: 'Account deleted' });
            setDeleteTarget(null);
          }
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
