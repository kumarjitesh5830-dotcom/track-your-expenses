import React, { useMemo, useState } from 'react';
import { format } from 'date-fns';
import { Download, Printer, Upload, FileJson, FileText, Layers, AlertCircle, CheckCircle2 } from 'lucide-react';
import { useFinanceData } from '../providers/FinanceDataProvider';
import { useAuth } from '../providers/AuthProvider';
import { useBranding } from '../providers/BrandingProvider';
import { useToast } from '../components/ui/Toast';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import type { TransactionType } from '../types/finance';
import { wipeUserSubcollections } from '../services/firestoreService';
import { safeSum, toMinorUnits } from '../utils/money';
import {
  formatPdfMoney,
  generateCompleteReportsBundlePdf,
  generateFinancialReportPdf,
  type PdfBreakdownBar,
} from '../utils/pdfReport';

type ReportKind = 'monthly' | 'annual' | 'category' | 'income' | 'expense' | 'account' | 'budget';

interface ParsedImportRow {
  title: string;
  type: TransactionType;
  amountMinor: number;
  date: string;
  time: string;
  merchant?: string;
  notes?: string;
  isDuplicate: boolean;
  error?: string;
}

export const ReportsBackupPage: React.FC = () => {
  const { firebaseUser, profile } = useAuth();
  const { branding } = useBranding();
  const {
    accounts,
    categories,
    transactions,
    budgets,
    goals,
    recurring,
    assets,
    liabilities,
    preferences,
    formatAmount,
    addTransaction,
    addAccount,
    addCategory,
    addBudget,
    addGoal,
    reloadAll,
  } = useFinanceData();
  const { pushToast } = useToast();

  const [reportKind, setReportKind] = useState<ReportKind>('monthly');
  const [selectedYear, setSelectedYear] = useState(format(new Date(), 'yyyy'));
  const [selectedMonth, setSelectedMonth] = useState(format(new Date(), 'yyyy-MM'));

  // Import state
  const [csvHeaders, setCsvHeaders] = useState<string[]>([]);
  const [csvRawRows, setCsvRawRows] = useState<string[][]>([]);
  const [colMap, setColMap] = useState({ title: 0, amount: 1, date: 2, type: -1, merchant: -1 });
  const [jsonBackupPreview, setJsonBackupPreview] = useState<Record<string, unknown[]> | null>(null);
  const [replaceBeforeImport, setReplaceBeforeImport] = useState(false);
  const [confirmImportOpen, setConfirmImportOpen] = useState(false);
  const [importing, setImporting] = useState(false);

  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);
  const accMap = useMemo(() => new Map(accounts.map((a) => [a.id, a.name])), [accounts]);

  const reportRows = useMemo(() => {
    if (reportKind === 'monthly') {
      const txs = transactions.filter((t) => t.date.startsWith(selectedMonth));
      return txs.map((t) => ({
        col1: t.date,
        col2: t.title,
        col3: t.type,
        col4: (t.categoryId && catMap.get(t.categoryId)) || '-',
        amountMinor: t.amountMinor,
      }));
    }
    if (reportKind === 'annual') {
      const out = [];
      for (let m = 1; m <= 12; m++) {
        const prefix = `${selectedYear}-${String(m).padStart(2, '0')}`;
        const inc = safeSum(transactions.filter((t) => t.date.startsWith(prefix) && t.type === 'income').map((t) => t.amountMinor));
        const exp = safeSum(transactions.filter((t) => t.date.startsWith(prefix) && t.type === 'expense').map((t) => t.amountMinor));
        out.push({ col1: prefix, col2: `Income ${formatAmount(inc)}`, col3: `Expense ${formatAmount(exp)}`, col4: 'Net Flow', amountMinor: inc - exp });
      }
      return out;
    }
    if (reportKind === 'category') {
      const grouped = new Map<string, number>();
      for (const t of transactions.filter((tx) => tx.type === 'expense')) {
        const label = (t.categoryId && catMap.get(t.categoryId)) || 'Uncategorized';
        grouped.set(label, (grouped.get(label) || 0) + t.amountMinor);
      }
      return Array.from(grouped.entries()).map(([name, amt]) => ({
        col1: name,
        col2: 'Category Total',
        col3: 'Expense',
        col4: '-',
        amountMinor: amt,
      }));
    }
    if (reportKind === 'income' || reportKind === 'expense') {
      return transactions
        .filter((t) => t.type === reportKind)
        .map((t) => ({
          col1: t.date,
          col2: t.title,
          col3: accMap.get(t.accountId) || '',
          col4: (t.categoryId && catMap.get(t.categoryId)) || '-',
          amountMinor: t.amountMinor,
        }));
    }
    if (reportKind === 'account') {
      return accounts.map((a) => ({
        col1: a.name,
        col2: a.type,
        col3: a.currency,
        col4: a.institution || '-',
        amountMinor: a.currentBalanceMinor,
      }));
    }
    return budgets.map((b) => {
      const spent = safeSum(
        transactions
          .filter((t) => t.type === 'expense' && t.date.startsWith(selectedMonth) && (!b.categoryId || t.categoryId === b.categoryId))
          .map((t) => t.amountMinor)
      );
      return {
        col1: b.name,
        col2: b.period,
        col3: `Spent ${formatAmount(spent)}`,
        col4: `Limit ${formatAmount(b.limitMinor)}`,
        amountMinor: b.limitMinor - spent,
      };
    });
  }, [reportKind, selectedMonth, selectedYear, transactions, accounts, budgets, catMap, accMap, formatAmount]);

  const [pdfBusy, setPdfBusy] = useState(false);

  const buildBreakdownBars = (txList: typeof transactions): PdfBreakdownBar[] => {
    const expensesOnly = txList.filter((t) => t.type === 'expense');
    const total = safeSum(expensesOnly.map((t) => t.amountMinor));
    if (total <= 0) return [];
    const grouped = new Map<string, number>();
    for (const t of expensesOnly) {
      const label = (t.categoryId && catMap.get(t.categoryId)) || 'Uncategorized';
      grouped.set(label, (grouped.get(label) || 0) + t.amountMinor);
    }
    return Array.from(grouped.entries())
      .map(([label, amountMinor]) => ({
        label,
        amountMinor,
        sharePct: (amountMinor / total) * 100,
      }))
      .sort((a, b) => b.amountMinor - a.amountMinor);
  };

  const columnsByKind: Record<ReportKind, [string, string, string, string, string]> = {
    monthly: ['Date', 'Transaction', 'Type', 'Category', 'Amount'],
    annual: ['Month', 'Income', 'Expense', 'Status', 'Net Flow'],
    category: ['Category', 'Breakdown', 'Type', 'Context', 'Total Spent'],
    income: ['Date', 'Source / Title', 'Account', 'Category', 'Amount'],
    expense: ['Date', 'Expense / Title', 'Account', 'Category', 'Amount'],
    account: ['Account', 'Type', 'Currency', 'Institution', 'Balance'],
    budget: ['Budget', 'Cycle', 'Spent', 'Limit', 'Remaining'],
  };

  const exportReportPdf = async (fromPrintFallback = false) => {
    setPdfBusy(true);
    try {
      const titleMap: Record<ReportKind, string> = {
        monthly: 'Monthly Financial Statement',
        annual: 'Annual Financial Summary',
        category: 'Category Expense Breakdown',
        income: 'Income Ledger Statement',
        expense: 'Expense Ledger Statement',
        account: 'Account Balances Statement',
        budget: 'Budget Utilization Report',
      };
      const periodLabel =
        reportKind === 'annual'
          ? `Year ${selectedYear}`
          : reportKind === 'monthly' || reportKind === 'budget'
            ? selectedMonth
            : 'All Records';

      const totalMinor = safeSum(reportRows.map((r) => r.amountMinor));
      const relevantTxs =
        reportKind === 'monthly'
          ? transactions.filter((t) => t.date.startsWith(selectedMonth))
          : reportKind === 'expense' || reportKind === 'category'
            ? transactions.filter((t) => t.type === 'expense')
            : [];
      const breakdownBars = buildBreakdownBars(relevantTxs);

      await generateFinancialReportPdf({
        appName: branding.appName,
        tagline: branding.tagline,
        logoUrl: branding.logoUrl,
        primaryColorHex: branding.colors.primary,
        ownerName: profile?.displayName || firebaseUser?.displayName || 'Account Owner',
        ownerEmail: profile?.email || firebaseUser?.email || '',
        reportTitle: titleMap[reportKind],
        periodLabel,
        currency: preferences.currency,
        locale: preferences.numberFormat,
        columns: columnsByKind[reportKind],
        rows: reportRows,
        totalMinor,
        breakdownBars,
        filename: `report_${reportKind}_${new Date().toISOString().slice(0, 10)}.pdf`,
      });

      pushToast({
        kind: 'success',
        title: fromPrintFallback ? 'Print-ready PDF downloaded' : 'High-resolution PDF downloaded',
        message: fromPrintFallback
          ? 'Browser print dialog is blocked in embedded preview, so a PDF was saved directly.'
          : undefined,
      });
    } finally {
      setPdfBusy(false);
    }
  };

  const exportExpensesPdf = async () => {
    setPdfBusy(true);
    try {
      const expenseTxs = transactions
        .filter((t) => t.type === 'expense')
        .sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`));
      const totalSpentMinor = safeSum(expenseTxs.map((t) => t.amountMinor));
      const breakdownBars = buildBreakdownBars(expenseTxs);
      const topCat = breakdownBars[0]?.label || 'None';

      await generateFinancialReportPdf({
        appName: branding.appName,
        tagline: branding.tagline,
        logoUrl: branding.logoUrl,
        primaryColorHex: branding.colors.primary,
        ownerName: profile?.displayName || firebaseUser?.displayName || 'Account Owner',
        ownerEmail: profile?.email || firebaseUser?.email || '',
        reportTitle: 'Personal Expenses Statement',
        periodLabel: 'All Recorded Expenses',
        currency: preferences.currency,
        locale: preferences.numberFormat,
        columns: ['Date', 'Expense & Merchant', 'Account', 'Category', 'Amount'],
        rows: expenseTxs.map((t) => ({
          col1: t.date,
          col2: t.merchant ? `${t.title} (${t.merchant})` : t.title,
          col3: accMap.get(t.accountId) || '-',
          col4: (t.categoryId && catMap.get(t.categoryId)) || 'Uncategorized',
          amountMinor: t.amountMinor,
        })),
        totalMinor: totalSpentMinor,
        summaryMetrics: [
          {
            label: 'Total Expenses',
            value: formatPdfMoney(totalSpentMinor, preferences.currency, preferences.numberFormat),
            tone: 'danger',
          },
          {
            label: 'Expense Entries',
            value: String(expenseTxs.length),
            tone: 'neutral',
          },
          {
            label: 'Top Category',
            value: topCat,
            tone: 'accent',
          },
          {
            label: 'Account Owner',
            value: profile?.displayName || firebaseUser?.displayName || 'Owner',
            tone: 'neutral',
          },
        ],
        breakdownBars,
        filename: `my_expenses_${new Date().toISOString().slice(0, 10)}.pdf`,
      });
      pushToast({ kind: 'success', title: 'Expenses high-resolution PDF downloaded' });
    } finally {
      setPdfBusy(false);
    }
  };

  const exportAllReportsPdf = async () => {
    setPdfBusy(true);
    try {
      const totalIncomeMinor = safeSum(
        transactions.filter((t) => t.type === 'income').map((t) => t.amountMinor)
      );
      const totalExpenseMinor = safeSum(
        transactions.filter((t) => t.type === 'expense').map((t) => t.amountMinor)
      );
      const netBalancesMinor = safeSum(accounts.map((a) => a.currentBalanceMinor));

      const monthlyTxs = transactions.filter((t) => t.date.startsWith(selectedMonth));
      const annualRows = Array.from({ length: 12 }, (_, idx) => {
        const prefix = `${selectedYear}-${String(idx + 1).padStart(2, '0')}`;
        const inc = safeSum(
          transactions.filter((t) => t.date.startsWith(prefix) && t.type === 'income').map((t) => t.amountMinor)
        );
        const exp = safeSum(
          transactions.filter((t) => t.date.startsWith(prefix) && t.type === 'expense').map((t) => t.amountMinor)
        );
        return {
          col1: prefix,
          col2: `Income ${formatPdfMoney(inc, preferences.currency, preferences.numberFormat)}`,
          col3: `Expense ${formatPdfMoney(exp, preferences.currency, preferences.numberFormat)}`,
          col4: 'Net Flow',
          amountMinor: inc - exp,
        };
      });

      const catGrouped = new Map<string, number>();
      for (const t of transactions.filter((tx) => tx.type === 'expense')) {
        const label = (t.categoryId && catMap.get(t.categoryId)) || 'Uncategorized';
        catGrouped.set(label, (catGrouped.get(label) || 0) + t.amountMinor);
      }

      const expenseRows = transactions
        .filter((t) => t.type === 'expense')
        .sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`))
        .map((t) => ({
          col1: t.date,
          col2: t.merchant ? `${t.title} (${t.merchant})` : t.title,
          col3: accMap.get(t.accountId) || '-',
          col4: (t.categoryId && catMap.get(t.categoryId)) || 'Uncategorized',
          amountMinor: t.amountMinor,
        }));

      const incomeRows = transactions
        .filter((t) => t.type === 'income')
        .sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`))
        .map((t) => ({
          col1: t.date,
          col2: t.title,
          col3: accMap.get(t.accountId) || '-',
          col4: (t.categoryId && catMap.get(t.categoryId)) || 'Income',
          amountMinor: t.amountMinor,
        }));

      const budgetRows = budgets.map((b) => {
        const spent = safeSum(
          transactions
            .filter(
              (t) =>
                t.type === 'expense' &&
                t.date.startsWith(selectedMonth) &&
                (!b.categoryId || t.categoryId === b.categoryId)
            )
            .map((t) => t.amountMinor)
        );
        return {
          col1: b.name,
          col2: b.period,
          col3: `Spent ${formatPdfMoney(spent, preferences.currency, preferences.numberFormat)}`,
          col4: `Limit ${formatPdfMoney(b.limitMinor, preferences.currency, preferences.numberFormat)}`,
          amountMinor: b.limitMinor - spent,
        };
      });

      await generateCompleteReportsBundlePdf({
        appName: branding.appName,
        tagline: branding.tagline,
        logoUrl: branding.logoUrl,
        primaryColorHex: branding.colors.primary,
        ownerName: profile?.displayName || firebaseUser?.displayName || 'Account Owner',
        ownerEmail: profile?.email || firebaseUser?.email || '',
        periodLabel: `${selectedMonth} & Year ${selectedYear}`,
        currency: preferences.currency,
        locale: preferences.numberFormat,
        summaryMetrics: [
          {
            label: 'Total Income',
            value: formatPdfMoney(totalIncomeMinor, preferences.currency, preferences.numberFormat),
            tone: 'success',
          },
          {
            label: 'Total Expenses',
            value: formatPdfMoney(totalExpenseMinor, preferences.currency, preferences.numberFormat),
            tone: 'danger',
          },
          {
            label: 'Net Balances',
            value: formatPdfMoney(netBalancesMinor, preferences.currency, preferences.numberFormat),
            tone: 'accent',
          },
          {
            label: 'All Transactions',
            value: String(transactions.length),
            tone: 'neutral',
          },
        ],
        sections: [
          {
            title: `Monthly Statement (${selectedMonth})`,
            columns: columnsByKind.monthly,
            rows: monthlyTxs.map((t) => ({
              col1: t.date,
              col2: t.title,
              col3: t.type,
              col4: (t.categoryId && catMap.get(t.categoryId)) || '-',
              amountMinor: t.amountMinor,
            })),
            totalLabel: 'Monthly Net',
            totalMinor: safeSum(
              monthlyTxs.map((t) => (t.type === 'income' ? t.amountMinor : t.type === 'expense' ? -t.amountMinor : 0))
            ),
          },
          {
            title: `Annual Financial Summary (${selectedYear})`,
            columns: columnsByKind.annual,
            rows: annualRows,
            totalLabel: 'Annual Net',
            totalMinor: safeSum(annualRows.map((r) => r.amountMinor)),
          },
          {
            title: 'Category Expense Breakdown',
            columns: columnsByKind.category,
            rows: Array.from(catGrouped.entries())
              .sort((a, b) => b[1] - a[1])
              .map(([name, amt]) => ({
                col1: name,
                col2: 'Category Total',
                col3: 'Expense',
                col4: '-',
                amountMinor: amt,
              })),
            totalLabel: 'Total Categorized',
            totalMinor: totalExpenseMinor,
          },
          {
            title: 'All Expenses Ledger',
            columns: columnsByKind.expense,
            rows: expenseRows,
            totalLabel: 'Total Expenses',
            totalMinor: totalExpenseMinor,
          },
          {
            title: 'Income Ledger',
            columns: columnsByKind.income,
            rows: incomeRows,
            totalLabel: 'Total Income',
            totalMinor: totalIncomeMinor,
          },
          {
            title: 'Account Balances',
            columns: columnsByKind.account,
            rows: accounts.map((a) => ({
              col1: a.name,
              col2: a.type,
              col3: a.currency,
              col4: a.institution || '-',
              amountMinor: a.currentBalanceMinor,
            })),
            totalLabel: 'Total Balances',
            totalMinor: netBalancesMinor,
          },
          {
            title: `Budget Utilization (${selectedMonth})`,
            columns: columnsByKind.budget,
            rows: budgetRows,
            totalLabel: 'Net Remaining',
            totalMinor: safeSum(budgetRows.map((r) => r.amountMinor)),
          },
        ],
        filename: `all_financial_reports_${new Date().toISOString().slice(0, 10)}.pdf`,
      });
      pushToast({ kind: 'success', title: 'Complete All-Reports high-resolution PDF downloaded' });
    } finally {
      setPdfBusy(false);
    }
  };

  const handlePrintOrPdf = () => {
    let isEmbedded = false;
    try {
      isEmbedded = window.self !== window.top;
    } catch {
      isEmbedded = true;
    }

    if (isEmbedded) {
      void exportReportPdf(true);
      return;
    }

    try {
      window.print();
    } catch {
      void exportReportPdf(true);
    }
  };

  const exportFullJsonBackup = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      uid: firebaseUser?.uid,
      version: 1,
      accounts,
      categories,
      transactions,
      budgets,
      goals,
      recurring,
      assets,
      liabilities,
      preferences,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `finance_backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast({ kind: 'success', title: 'Full JSON backup exported' });
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    if (file.name.endsWith('.json')) {
      try {
        const parsed = JSON.parse(text);
        if (!Array.isArray(parsed.transactions) && !Array.isArray(parsed.accounts)) {
          pushToast({ kind: 'error', title: 'Invalid backup JSON structure' });
          return;
        }
        setJsonBackupPreview(parsed);
        setCsvHeaders([]);
        setCsvRawRows([]);
      } catch {
        pushToast({ kind: 'error', title: 'Malformed JSON file' });
      }
      return;
    }

    // Simple CSV parser handling quoted fields
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2) {
      pushToast({ kind: 'error', title: 'CSV must contain a header row and at least 1 data row' });
      return;
    }
    const splitCsv = (line: string) => {
      const out: string[] = [];
      let cur = '';
      let inQuotes = false;
      for (const ch of line) {
        if (ch === '"') inQuotes = !inQuotes;
        else if (ch === ',' && !inQuotes) {
          out.push(cur.trim());
          cur = '';
        } else cur += ch;
      }
      out.push(cur.trim());
      return out;
    };
    const headers = splitCsv(lines[0]);
    const rows = lines.slice(1).map(splitCsv);
    setCsvHeaders(headers);
    setCsvRawRows(rows);
    setJsonBackupPreview(null);
  };

  const parsedCsvPreview = useMemo<ParsedImportRow[]>(() => {
    if (csvRawRows.length === 0) return [];
    const existingKeys = new Set(
      transactions.map((t) => `${t.date}|${t.title.toLowerCase()}|${t.amountMinor}`)
    );

    return csvRawRows.map((row) => {
      const title = row[colMap.title] || '';
      const rawAmount = row[colMap.amount] || '0';
      const rawDate = row[colMap.date] || format(new Date(), 'yyyy-MM-dd');
      const rawType = colMap.type >= 0 ? (row[colMap.type] || 'expense').toLowerCase() : 'expense';
      const type: TransactionType =
        rawType === 'income' || rawType === 'refund' || rawType === 'transfer' ? rawType : 'expense';
      const amountMinor = Math.abs(toMinorUnits(rawAmount, preferences.currency));
      const validDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate);
      const isDuplicate = existingKeys.has(`${rawDate}|${title.toLowerCase()}|${amountMinor}`);

      let error: string | undefined;
      if (!title) error = 'Missing title';
      else if (amountMinor <= 0) error = 'Invalid amount';
      else if (!validDate) error = 'Date must be YYYY-MM-DD';

      return {
        title,
        type,
        amountMinor,
        date: validDate ? rawDate : format(new Date(), 'yyyy-MM-dd'),
        time: '12:00',
        merchant: colMap.merchant >= 0 ? row[colMap.merchant] : undefined,
        isDuplicate,
        error,
      };
    });
  }, [csvRawRows, colMap, transactions, preferences.currency]);

  const executeImport = async () => {
    if (!firebaseUser) return;
    setImporting(true);
    try {
      if (replaceBeforeImport) {
        await wipeUserSubcollections(firebaseUser.uid);
        await reloadAll();
      }

      if (jsonBackupPreview) {
        const accs = (jsonBackupPreview.accounts || []) as Array<Record<string, unknown>>;
        const cats = (jsonBackupPreview.categories || []) as Array<Record<string, unknown>>;
        const txs = (jsonBackupPreview.transactions || []) as Array<Record<string, unknown>>;
        const bgts = (jsonBackupPreview.budgets || []) as Array<Record<string, unknown>>;
        const gls = (jsonBackupPreview.goals || []) as Array<Record<string, unknown>>;

        const accIdMap = new Map<string, string>();
        for (const a of accs) {
          const created = await addAccount({
            name: String(a.name || 'Imported Account'),
            type: (a.type as 'bank') || 'bank',
            openingBalanceMinor: Number(a.openingBalanceMinor || 0),
            currentBalanceMinor: Number(a.openingBalanceMinor || 0),
            currency: (a.currency as 'INR') || preferences.currency,
            isArchived: Boolean(a.isArchived),
          });
          accIdMap.set(String(a.id), created.id);
        }

        const catIdMap = new Map<string, string>();
        for (const c of cats) {
          const created = await addCategory({
            name: String(c.name || 'Imported Category'),
            kind: (c.kind as 'expense') || 'expense',
            color: String(c.color || '#7C3AED'),
            icon: String(c.icon || 'Tag'),
            isEssential: Boolean(c.isEssential),
          });
          catIdMap.set(String(c.id), created.id);
        }

        const fallbackAcc = accounts[0]?.id || Array.from(accIdMap.values())[0];
        let importedCount = 0;
        for (const t of txs) {
          const mappedAcc = accIdMap.get(String(t.accountId)) || fallbackAcc;
          if (!mappedAcc) continue;
          await addTransaction({
            type: (t.type as TransactionType) || 'expense',
            title: String(t.title || 'Imported Entry'),
            amountMinor: Math.max(1, Number(t.amountMinor || 0)),
            accountId: mappedAcc,
            categoryId: t.categoryId ? catIdMap.get(String(t.categoryId)) : undefined,
            date: String(t.date || format(new Date(), 'yyyy-MM-dd')),
            time: String(t.time || '12:00'),
            merchant: t.merchant ? String(t.merchant) : undefined,
            notes: t.notes ? String(t.notes) : undefined,
          });
          importedCount++;
        }

        for (const b of bgts) {
          await addBudget({
            name: String(b.name || 'Budget'),
            period: (b.period as 'monthly') || 'monthly',
            limitMinor: Math.max(1, Number(b.limitMinor || 10000)),
            rolloverEnabled: Boolean(b.rolloverEnabled),
          });
        }
        for (const g of gls) {
          await addGoal({
            name: String(g.name || 'Goal'),
            targetMinor: Math.max(1, Number(g.targetMinor || 10000)),
            currentMinor: Math.max(0, Number(g.currentMinor || 0)),
            targetDate: String(g.targetDate || format(new Date(), 'yyyy-MM-dd')),
            priority: (g.priority as 'medium') || 'medium',
          });
        }

        pushToast({ kind: 'success', title: `Backup restored (${importedCount} transactions)` });
        setJsonBackupPreview(null);
      } else if (parsedCsvPreview.length > 0) {
        const targetAcc = accounts[0]?.id;
        if (!targetAcc) {
          pushToast({ kind: 'error', title: 'Create at least one account before importing CSV' });
          return;
        }
        let imported = 0;
        for (const row of parsedCsvPreview) {
          if (row.error || row.isDuplicate) continue;
          await addTransaction({
            type: row.type,
            title: row.title,
            amountMinor: row.amountMinor,
            accountId: targetAcc,
            date: row.date,
            time: row.time,
            merchant: row.merchant,
          });
          imported++;
        }
        pushToast({ kind: 'success', title: `Imported ${imported} unique CSV rows` });
        setCsvHeaders([]);
        setCsvRawRows([]);
      }
      setConfirmImportOpen(false);
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold">Reports & Backup Center</h2>
          <p className="text-xs text-[var(--brand-text-muted)]">
            Generate high-resolution PDF statements for all reports and expenses, export JSON backups, or import CSV/JSON records.
          </p>
        </div>
        <div className="no-print flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={pdfBusy}
            onClick={() => void exportReportPdf(false)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--brand-primary)] px-3.5 py-2 text-xs font-medium text-white whitespace-nowrap hover:opacity-90 disabled:opacity-60"
          >
            <FileText className="h-3.5 w-3.5" />
            {pdfBusy ? 'Generating PDF...' : 'Download Report PDF'}
          </button>
          <button
            type="button"
            disabled={pdfBusy}
            onClick={() => void exportExpensesPdf()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2 text-xs font-medium text-rose-300 hover:bg-rose-500/20 whitespace-nowrap disabled:opacity-60"
          >
            <Download className="h-3.5 w-3.5" />
            Expenses PDF
          </button>
          <button
            type="button"
            disabled={pdfBusy}
            onClick={() => void exportAllReportsPdf()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[var(--brand-surface)] px-3.5 py-2 text-xs font-medium hover:bg-white/5 whitespace-nowrap disabled:opacity-60"
          >
            <Layers className="h-3.5 w-3.5 text-[var(--brand-accent)]" />
            All Reports (PDF)
          </button>
          <button
            type="button"
            onClick={handlePrintOrPdf}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[var(--brand-surface)] px-3.5 py-2 text-xs font-medium hover:bg-white/5 whitespace-nowrap"
          >
            <Printer className="h-3.5 w-3.5" />
            Print / PDF
          </button>
          <button
            type="button"
            onClick={exportFullJsonBackup}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[var(--brand-surface)] px-3.5 py-2 text-xs font-medium hover:bg-white/5 whitespace-nowrap"
          >
            <FileJson className="h-3.5 w-3.5" />
            Backup JSON
          </button>
        </div>
      </div>

      {/* Report Selector & Table */}
      <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1 rounded-xl bg-black/20 p-1">
            {(['monthly', 'annual', 'category', 'income', 'expense', 'account', 'budget'] as ReportKind[]).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setReportKind(k)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize ${
                  reportKind === k ? 'bg-[var(--brand-primary)] text-white' : 'text-[var(--brand-text-muted)]'
                }`}
              >
                {k}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            {reportKind === 'annual' ? (
              <input
                type="number"
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value)}
                className="w-24 rounded-xl border border-white/10 bg-black/20 px-3 py-1.5 font-mono-num text-xs"
              />
            ) : (
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="rounded-xl border border-white/10 bg-black/20 px-3 py-1.5 font-mono-num text-xs"
              />
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-white/10 text-[var(--brand-text-muted)]">
              <tr>
                <th className="py-2.5 px-3 font-medium">Primary</th>
                <th className="py-2.5 px-3 font-medium">Detail</th>
                <th className="py-2.5 px-3 font-medium">Classification</th>
                <th className="py-2.5 px-3 font-medium">Context</th>
                <th className="py-2.5 px-3 font-medium text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {reportRows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-[var(--brand-text-muted)]">
                    No records available for this report view.
                  </td>
                </tr>
              ) : (
                reportRows.map((r, i) => (
                  <tr key={i}>
                    <td className="py-2.5 px-3 font-medium">{r.col1}</td>
                    <td className="py-2.5 px-3 text-[var(--brand-text-muted)]">{r.col2}</td>
                    <td className="py-2.5 px-3 capitalize text-[var(--brand-text-muted)]">{r.col3}</td>
                    <td className="py-2.5 px-3 text-[var(--brand-text-muted)]">{r.col4}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num font-semibold">{formatAmount(r.amountMinor)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Import & Restore Studio */}
      <div className="no-print rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold">Import CSV or Restore JSON Backup</h3>
            <p className="text-xs text-[var(--brand-text-muted)]">
              Includes column mapping, schema validation, duplicate detection, and preview before committing.
            </p>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-medium hover:bg-white/10">
            <Upload className="h-3.5 w-3.5" />
            Select JSON or CSV File
            <input type="file" accept=".json,.csv" onChange={handleFileUpload} className="hidden" />
          </label>
        </div>

        {csvHeaders.length > 0 && (
          <div className="space-y-4 border-t border-white/10 pt-4">
            <p className="text-xs font-semibold">Map CSV Columns</p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5 text-xs">
              {(
                [
                  ['title', 'Title'],
                  ['amount', 'Amount'],
                  ['date', 'Date (YYYY-MM-DD)'],
                  ['type', 'Type (Optional)'],
                  ['merchant', 'Merchant (Optional)'],
                ] as const
              ).map(([field, label]) => (
                <div key={field}>
                  <label className="block text-[11px] text-[var(--brand-text-muted)]">{label}</label>
                  <select
                    value={colMap[field]}
                    onChange={(e) => setColMap((m) => ({ ...m, [field]: Number(e.target.value) }))}
                    className="mt-1 w-full rounded-lg border border-white/10 bg-[var(--brand-surface)] px-2 py-1.5 text-xs"
                  >
                    {(field === 'type' || field === 'merchant') && <option value={-1}>Skip</option>}
                    {csvHeaders.map((h, idx) => (
                      <option key={idx} value={idx}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>

            <div className="max-h-56 overflow-y-auto rounded-xl border border-white/10 p-3 space-y-2 text-xs">
              {parsedCsvPreview.slice(0, 20).map((row, idx) => (
                <div key={idx} className="flex items-center justify-between gap-3 border-b border-white/5 pb-1.5">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{row.title || '(Empty Title)'}</p>
                    <p className="text-[11px] text-[var(--brand-text-muted)]">
                      {row.date} · {row.type}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono-num">{formatAmount(row.amountMinor)}</span>
                    {row.error ? (
                      <span className="inline-flex items-center gap-1 text-rose-400">
                        <AlertCircle className="h-3.5 w-3.5" />
                        {row.error}
                      </span>
                    ) : row.isDuplicate ? (
                      <span className="text-amber-400">Duplicate (Skipped)</span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-emerald-400">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Ready
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={replaceBeforeImport}
                  onChange={(e) => setReplaceBeforeImport(e.target.checked)}
                  className="h-4 w-4 accent-[var(--brand-primary)]"
                />
                Replace existing financial records before importing
              </label>
              <button
                type="button"
                onClick={() => setConfirmImportOpen(true)}
                className="rounded-xl bg-[var(--brand-primary)] px-4 py-2 text-xs font-medium text-white"
              >
                Import Valid Rows ({parsedCsvPreview.filter((r) => !r.error && !r.isDuplicate).length})
              </button>
            </div>
          </div>
        )}

        {jsonBackupPreview && (
          <div className="space-y-4 border-t border-white/10 pt-4 text-xs">
            <p className="font-semibold">Backup Preview</p>
            <p className="text-[var(--brand-text-muted)]">
              Accounts: {(jsonBackupPreview.accounts || []).length} · Categories:{' '}
              {(jsonBackupPreview.categories || []).length} · Transactions:{' '}
              {(jsonBackupPreview.transactions || []).length} · Budgets: {(jsonBackupPreview.budgets || []).length} ·
              Goals: {(jsonBackupPreview.goals || []).length}
            </p>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={replaceBeforeImport}
                  onChange={(e) => setReplaceBeforeImport(e.target.checked)}
                  className="h-4 w-4 accent-[var(--brand-primary)]"
                />
                Wipe current records before restoring backup
              </label>
              <button
                type="button"
                onClick={() => setConfirmImportOpen(true)}
                className="rounded-xl bg-[var(--brand-primary)] px-4 py-2 text-xs font-medium text-white"
              >
                Restore Backup
              </button>
            </div>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirmImportOpen}
        title={replaceBeforeImport ? 'Confirm Replace & Import' : 'Confirm Data Import'}
        description={
          replaceBeforeImport
            ? 'This will permanently delete your current records and replace them with the selected import.'
            : 'Valid non-duplicate entries will be added to your Firestore account.'
        }
        confirmLabel={importing ? 'Importing...' : 'Proceed'}
        destructive={replaceBeforeImport}
        loading={importing}
        onConfirm={executeImport}
        onCancel={() => setConfirmImportOpen(false)}
      />
    </div>
  );
};
