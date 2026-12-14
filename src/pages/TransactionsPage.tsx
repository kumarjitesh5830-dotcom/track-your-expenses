import React, { useMemo, useState } from 'react';
import {
  Plus,
  Search,
  Copy,
  Pencil,
  Trash2,
  Download,
  FileText,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { useFinanceData } from '../providers/FinanceDataProvider';
import { useAuth } from '../providers/AuthProvider';
import { useBranding } from '../providers/BrandingProvider';
import { useToast } from '../components/ui/Toast';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { TransactionModal } from '../components/finance/TransactionModal';
import type { Transaction, TransactionType } from '../types/finance';
import { safeSum } from '../utils/money';
import { formatPdfMoney, generateFinancialReportPdf, type PdfBreakdownBar } from '../utils/pdfReport';

const PAGE_SIZE = 20;

export const TransactionsPage: React.FC = () => {
  const { firebaseUser, profile } = useAuth();
  const { branding } = useBranding();
  const {
    transactions,
    accounts,
    categories,
    preferences,
    formatAmount,
    addTransaction,
    editTransaction,
    removeTransaction,
  } = useFinanceData();
  const { pushToast } = useToast();

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | TransactionType>('all');
  const [accountFilter, setAccountFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [sortBy, setSortBy] = useState<'date_desc' | 'date_asc' | 'amount_desc' | 'amount_asc'>('date_desc');
  const [page, setPage] = useState(1);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkCategory, setBulkCategory] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Transaction | null>(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const accountMap = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = transactions.filter((t) => {
      if (typeFilter !== 'all' && t.type !== typeFilter) return false;
      if (accountFilter !== 'all' && t.accountId !== accountFilter && t.toAccountId !== accountFilter) return false;
      if (categoryFilter !== 'all' && t.categoryId !== categoryFilter) return false;
      if (q) {
        const hay = `${t.title} ${t.merchant || ''} ${t.notes || ''} ${(t.tags || []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'date_asc') return `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`);
      if (sortBy === 'amount_desc') return b.amountMinor - a.amountMinor;
      if (sortBy === 'amount_asc') return a.amountMinor - b.amountMinor;
      return `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`);
    });
  }, [transactions, search, typeFilter, accountFilter, categoryFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleSelectPage = () => {
    const pageIds = paged.map((p) => p.id);
    const allSelected = pageIds.every((id) => selectedIds.includes(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !pageIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...pageIds])));
    }
  };

  const handleDuplicate = async (tx: Transaction) => {
    try {
      await addTransaction({
        type: tx.type,
        title: `${tx.title} (Copy)`,
        amountMinor: tx.amountMinor,
        accountId: tx.accountId,
        toAccountId: tx.toAccountId,
        categoryId: tx.categoryId,
        date: tx.date,
        time: tx.time,
        merchant: tx.merchant,
        paymentMethod: tx.paymentMethod,
        notes: tx.notes,
        tags: tx.tags,
      });
      pushToast({ kind: 'success', title: 'Transaction duplicated' });
    } catch (err) {
      pushToast({ kind: 'error', title: 'Duplicate failed', message: err instanceof Error ? err.message : '' });
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    const snapshot = deleteTarget;
    try {
      await removeTransaction(snapshot.id);
      setDeleteTarget(null);
      pushToast({
        kind: 'info',
        title: 'Transaction deleted',
        message: snapshot.title,
        actionLabel: 'Undo',
        onAction: async () => {
          await addTransaction({
            type: snapshot.type,
            title: snapshot.title,
            amountMinor: snapshot.amountMinor,
            accountId: snapshot.accountId,
            toAccountId: snapshot.toAccountId,
            categoryId: snapshot.categoryId,
            date: snapshot.date,
            time: snapshot.time,
            merchant: snapshot.merchant,
            paymentMethod: snapshot.paymentMethod,
            notes: snapshot.notes,
            tags: snapshot.tags,
          });
        },
      });
    } finally {
      setBusy(false);
    }
  };

  const handleBulkCategoryApply = async () => {
    if (!bulkCategory || selectedIds.length === 0) return;
    setBusy(true);
    try {
      for (const id of selectedIds) {
        const tx = transactions.find((t) => t.id === id);
        if (!tx || tx.type === 'transfer') continue;
        await editTransaction(tx.id, {
          type: tx.type,
          title: tx.title,
          amountMinor: tx.amountMinor,
          accountId: tx.accountId,
          toAccountId: tx.toAccountId,
          categoryId: bulkCategory,
          date: tx.date,
          time: tx.time,
          merchant: tx.merchant,
          paymentMethod: tx.paymentMethod,
          notes: tx.notes,
          tags: tx.tags,
          receiptUrl: tx.receiptUrl,
        });
      }
      pushToast({ kind: 'success', title: `Updated ${selectedIds.length} entries` });
      setSelectedIds([]);
      setBulkCategory('');
    } finally {
      setBusy(false);
    }
  };

  const handleBulkDelete = async () => {
    setBusy(true);
    try {
      for (const id of selectedIds) {
        await removeTransaction(id);
      }
      pushToast({ kind: 'success', title: `Deleted ${selectedIds.length} entries` });
      setSelectedIds([]);
      setBulkDeleteOpen(false);
    } finally {
      setBusy(false);
    }
  };

  const [pdfBusy, setPdfBusy] = useState(false);

  const handleExportExpensesPdf = async () => {
    setPdfBusy(true);
    try {
      const expenseItems = (typeFilter === 'all' || typeFilter === 'expense' ? filtered : transactions).filter(
        (t) => t.type === 'expense'
      );
      const totalExpenseMinor = safeSum(expenseItems.map((t) => t.amountMinor));
      const grouped = new Map<string, number>();
      for (const t of expenseItems) {
        const catName = (t.categoryId && categoryMap.get(t.categoryId)?.name) || 'Uncategorized';
        grouped.set(catName, (grouped.get(catName) || 0) + t.amountMinor);
      }
      const breakdownBars: PdfBreakdownBar[] =
        totalExpenseMinor > 0
          ? Array.from(grouped.entries())
              .map(([label, amountMinor]) => ({
                label,
                amountMinor,
                sharePct: (amountMinor / totalExpenseMinor) * 100,
              }))
              .sort((a, b) => b.amountMinor - a.amountMinor)
          : [];

      await generateFinancialReportPdf({
        appName: branding.appName,
        tagline: branding.tagline,
        logoUrl: branding.logoUrl,
        primaryColorHex: branding.colors.primary,
        ownerName: profile?.displayName || firebaseUser?.displayName || 'Account Owner',
        ownerEmail: profile?.email || firebaseUser?.email || '',
        reportTitle: 'Personal Expenses Statement',
        periodLabel: search ? `Filtered: "${search}"` : 'Recorded Expenses',
        currency: preferences.currency,
        locale: preferences.numberFormat,
        columns: ['Date', 'Expense & Merchant', 'Account', 'Category', 'Amount'],
        rows: expenseItems.map((t) => ({
          col1: t.date,
          col2: t.merchant ? `${t.title} (${t.merchant})` : t.title,
          col3: accountMap.get(t.accountId)?.name || '-',
          col4: (t.categoryId && categoryMap.get(t.categoryId)?.name) || 'Uncategorized',
          amountMinor: t.amountMinor,
        })),
        totalMinor: totalExpenseMinor,
        summaryMetrics: [
          {
            label: 'Total Expenses',
            value: formatPdfMoney(totalExpenseMinor, preferences.currency, preferences.numberFormat),
            tone: 'danger',
          },
          {
            label: 'Expense Entries',
            value: String(expenseItems.length),
            tone: 'neutral',
          },
          {
            label: 'Top Category',
            value: breakdownBars[0]?.label || 'None',
            tone: 'accent',
          },
          {
            label: 'Account Owner',
            value: profile?.displayName || firebaseUser?.displayName || 'Owner',
            tone: 'neutral',
          },
        ],
        breakdownBars,
        filename: `expenses_report_${new Date().toISOString().slice(0, 10)}.pdf`,
      });
      pushToast({ kind: 'success', title: 'Expenses high-resolution PDF downloaded' });
    } finally {
      setPdfBusy(false);
    }
  };

  const handleExportLedgerPdf = async () => {
    setPdfBusy(true);
    try {
      const incomeMinor = safeSum(filtered.filter((t) => t.type === 'income').map((t) => t.amountMinor));
      const expenseMinor = safeSum(filtered.filter((t) => t.type === 'expense').map((t) => t.amountMinor));
      const netMinor = incomeMinor - expenseMinor;

      await generateFinancialReportPdf({
        appName: branding.appName,
        tagline: branding.tagline,
        logoUrl: branding.logoUrl,
        primaryColorHex: branding.colors.primary,
        ownerName: profile?.displayName || firebaseUser?.displayName || 'Account Owner',
        ownerEmail: profile?.email || firebaseUser?.email || '',
        reportTitle: 'Transaction Ledger Statement',
        periodLabel: typeFilter === 'all' ? 'Filtered Ledger' : `Type: ${typeFilter}`,
        currency: preferences.currency,
        locale: preferences.numberFormat,
        columns: ['Date', 'Title & Merchant', 'Account / Type', 'Category', 'Amount'],
        rows: filtered.map((t) => ({
          col1: t.date,
          col2: t.merchant ? `${t.title} (${t.merchant})` : t.title,
          col3: `${accountMap.get(t.accountId)?.name || '-'} (${t.type})`,
          col4: (t.categoryId && categoryMap.get(t.categoryId)?.name) || '-',
          amountMinor: t.type === 'expense' ? -t.amountMinor : t.amountMinor,
        })),
        totalMinor: netMinor,
        summaryMetrics: [
          {
            label: 'Total Income',
            value: formatPdfMoney(incomeMinor, preferences.currency, preferences.numberFormat),
            tone: 'success',
          },
          {
            label: 'Total Expenses',
            value: formatPdfMoney(expenseMinor, preferences.currency, preferences.numberFormat),
            tone: 'danger',
          },
          {
            label: 'Net Flow',
            value: formatPdfMoney(netMinor, preferences.currency, preferences.numberFormat),
            tone: 'accent',
          },
          {
            label: 'Records',
            value: String(filtered.length),
            tone: 'neutral',
          },
        ],
        filename: `ledger_statement_${new Date().toISOString().slice(0, 10)}.pdf`,
      });
      pushToast({ kind: 'success', title: 'Ledger high-resolution PDF downloaded' });
    } finally {
      setPdfBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold">Transaction Ledger</h2>
          <p className="text-xs text-[var(--brand-text-muted)]">
            {filtered.length} matching records · Atomic account balance updates
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={pdfBusy}
            onClick={() => void handleExportExpensesPdf()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2 text-xs font-medium text-rose-300 hover:bg-rose-500/20 whitespace-nowrap disabled:opacity-60"
          >
            <Download className="h-3.5 w-3.5" />
            {pdfBusy ? 'Generating...' : 'Expenses PDF'}
          </button>
          <button
            type="button"
            disabled={pdfBusy}
            onClick={() => void handleExportLedgerPdf()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] px-3.5 py-2 text-xs font-medium hover:bg-white/5 whitespace-nowrap disabled:opacity-60"
          >
            <FileText className="h-3.5 w-3.5" />
            Ledger PDF
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingTx(null);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--brand-primary)] px-4 py-2 text-xs font-medium text-white hover:opacity-90 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Transaction
          </button>
        </div>
      </div>

      {/* Filters Row */}
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] p-4 md:grid-cols-12">
        <div className="md:col-span-4 relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--brand-text-muted)]" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search title, merchant, notes, tags..."
            className="w-full rounded-xl border border-white/10 bg-black/20 pl-9 pr-3 py-2 text-xs text-[var(--brand-text)]"
          />
        </div>

        <select
          value={typeFilter}
          onChange={(e) => {
            setTypeFilter(e.target.value as 'all' | TransactionType);
            setPage(1);
          }}
          className="md:col-span-2 rounded-xl border border-white/10 bg-[var(--brand-surface)] px-3 py-2 text-xs"
        >
          <option value="all">All Types</option>
          <option value="expense">Expense</option>
          <option value="income">Income</option>
          <option value="transfer">Transfer</option>
          <option value="refund">Refund</option>
        </select>

        <select
          value={accountFilter}
          onChange={(e) => {
            setAccountFilter(e.target.value);
            setPage(1);
          }}
          className="md:col-span-2 rounded-xl border border-white/10 bg-[var(--brand-surface)] px-3 py-2 text-xs"
        >
          <option value="all">All Accounts</option>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>

        <select
          value={categoryFilter}
          onChange={(e) => {
            setCategoryFilter(e.target.value);
            setPage(1);
          }}
          className="md:col-span-2 rounded-xl border border-white/10 bg-[var(--brand-surface)] px-3 py-2 text-xs"
        >
          <option value="all">All Categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>

        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
          className="md:col-span-2 rounded-xl border border-white/10 bg-[var(--brand-surface)] px-3 py-2 text-xs"
        >
          <option value="date_desc">Newest First</option>
          <option value="date_asc">Oldest First</option>
          <option value="amount_desc">Highest Amount</option>
          <option value="amount_asc">Lowest Amount</option>
        </select>
      </div>

      {/* Bulk Action Bar */}
      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-violet-500/30 bg-violet-500/10 px-4 py-3 text-xs">
          <span className="font-medium">{selectedIds.length} selected</span>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={bulkCategory}
              onChange={(e) => setBulkCategory(e.target.value)}
              className="rounded-lg border border-white/15 bg-[var(--brand-surface)] px-2.5 py-1.5 text-xs"
            >
              <option value="">Assign category...</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={!bulkCategory || busy}
              onClick={handleBulkCategoryApply}
              className="rounded-lg bg-[var(--brand-primary)] px-3 py-1.5 font-medium text-white disabled:opacity-40"
            >
              Apply Category
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setBulkDeleteOpen(true)}
              className="rounded-lg bg-rose-600 px-3 py-1.5 font-medium text-white hover:bg-rose-500"
            >
              Delete Selected
            </button>
          </div>
        </div>
      )}

      {/* High-Density Ledger Table */}
      <div className="overflow-hidden rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)]">
        {paged.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-12 text-center">
            <p className="text-sm font-medium">No transactions match your filters</p>
            <p className="mt-1 text-xs text-[var(--brand-text-muted)]">
              Record an income, expense, transfer, or refund to begin tracking.
            </p>
            <button
              type="button"
              onClick={() => {
                setEditingTx(null);
                setModalOpen(true);
              }}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[var(--brand-primary)] px-4 py-2 text-xs font-medium text-white"
            >
              <Plus className="h-3.5 w-3.5" />
              Log First Entry
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/10 text-[var(--brand-text-muted)]">
                <tr>
                  <th className="py-3 pl-4 pr-2 w-8">
                    <input
                      type="checkbox"
                      aria-label="Select page"
                      checked={paged.length > 0 && paged.every((p) => selectedIds.includes(p.id))}
                      onChange={toggleSelectPage}
                      className="h-4 w-4 accent-[var(--brand-primary)]"
                    />
                  </th>
                  <th className="py-3 px-3 font-medium">Entry</th>
                  <th className="py-3 px-3 font-medium">Account</th>
                  <th className="py-3 px-3 font-medium">Category</th>
                  <th className="py-3 px-3 font-medium">Date</th>
                  <th className="py-3 px-3 font-medium text-right">Amount</th>
                  <th className="py-3 pl-3 pr-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {paged.map((tx) => {
                  const acc = accountMap.get(tx.accountId);
                  const toAcc = tx.toAccountId ? accountMap.get(tx.toAccountId) : undefined;
                  const cat = tx.categoryId ? categoryMap.get(tx.categoryId) : undefined;
                  const amtColor =
                    tx.type === 'income' || tx.type === 'refund'
                      ? 'text-emerald-400'
                      : tx.type === 'transfer'
                      ? 'text-sky-400'
                      : 'text-[var(--brand-text)]';

                  return (
                    <tr key={tx.id} className="hover:bg-white/[0.02] transition-colors">
                      <td className="py-3 pl-4 pr-2">
                        <input
                          type="checkbox"
                          aria-label={`Select ${tx.title}`}
                          checked={selectedIds.includes(tx.id)}
                          onChange={() => toggleSelect(tx.id)}
                          className="h-4 w-4 accent-[var(--brand-primary)]"
                        />
                      </td>
                      <td className="py-3 px-3 max-w-[260px]">
                        <p className="truncate font-medium text-[var(--brand-text)]">{tx.title}</p>
                        <p className="truncate text-[11px] text-[var(--brand-text-muted)]">
                          {tx.type}
                          {tx.merchant ? ` · ${tx.merchant}` : ''}
                          {tx.paymentMethod ? ` · ${tx.paymentMethod}` : ''}
                        </p>
                      </td>
                      <td className="py-3 px-3 text-[var(--brand-text-muted)] whitespace-nowrap">
                        {acc?.name || 'Unknown'}
                        {toAcc ? ` -> ${toAcc.name}` : ''}
                      </td>
                      <td className="py-3 px-3 text-[var(--brand-text-muted)] whitespace-nowrap">
                        {tx.type === 'transfer' ? 'Internal Transfer' : cat?.name || 'Uncategorized'}
                      </td>
                      <td className="py-3 px-3 font-mono-num text-[var(--brand-text-muted)] whitespace-nowrap">
                        {tx.date} · {tx.time}
                      </td>
                      <td className={`py-3 px-3 text-right font-mono-num font-semibold whitespace-nowrap ${amtColor}`}>
                        {tx.type === 'income' || tx.type === 'refund' ? '+' : tx.type === 'expense' ? '-' : ''}
                        {formatAmount(tx.amountMinor, acc?.currency)}
                      </td>
                      <td className="py-3 pl-3 pr-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {tx.receiptUrl && (
                            <a
                              href={tx.receiptUrl}
                              target="_blank"
                              rel="noreferrer"
                              title="View Receipt"
                              className="rounded-lg p-1.5 text-[var(--brand-text-muted)] hover:bg-white/10 hover:text-[var(--brand-text)]"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          )}
                          <button
                            type="button"
                            title="Duplicate"
                            onClick={() => handleDuplicate(tx)}
                            className="rounded-lg p-1.5 text-[var(--brand-text-muted)] hover:bg-white/10 hover:text-[var(--brand-text)]"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Edit"
                            onClick={() => {
                              setEditingTx(tx);
                              setModalOpen(true);
                            }}
                            className="rounded-lg p-1.5 text-[var(--brand-text-muted)] hover:bg-white/10 hover:text-[var(--brand-text)]"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Delete"
                            onClick={() => setDeleteTarget(tx)}
                            className="rounded-lg p-1.5 text-[var(--brand-text-muted)] hover:bg-rose-500/10 hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-white/10 px-4 py-3 text-xs text-[var(--brand-text-muted)]">
            <span>
              Page {page} of {totalPages}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1 disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Prev
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1 disabled:opacity-40"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {modalOpen && (
        <TransactionModal
          open={modalOpen}
          editing={editingTx}
          onClose={() => {
            setModalOpen(false);
            setEditingTx(null);
          }}
        />
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Transaction"
        description={`Delete "${deleteTarget?.title}"? Associated account balances will be reverted automatically.`}
        confirmLabel="Delete"
        destructive
        loading={busy}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setDeleteTarget(null)}
      />

      <ConfirmDialog
        open={bulkDeleteOpen}
        title="Delete Selected Transactions"
        description={`Delete ${selectedIds.length} selected entries and revert their account balance impacts?`}
        confirmLabel="Delete All Selected"
        destructive
        loading={busy}
        onConfirm={handleBulkDelete}
        onCancel={() => setBulkDeleteOpen(false)}
      />
    </div>
  );
};
