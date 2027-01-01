import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Upload, ArrowRight, AlertCircle, RefreshCw, FileText } from 'lucide-react';
import { dashboardApi, extractErrorMessage } from '../services/api';
import { StatusBadge } from '../components/StatusBadge';
import { InfoTooltip } from '../components/InfoTooltip';
import { EmptyState } from '../components/EmptyState';
import { formatCurrency, formatDate, formatDateTime, humanizeStatus } from '../utils/format';

export function DashboardPage() {
  const [summary, setSummary] = useState(null);
  const [recent, setRecent] = useState([]);
  const [activity, setActivity] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [s, r, a] = await Promise.all([
        dashboardApi.getSummary(),
        dashboardApi.getRecentInvoices(),
        dashboardApi.getActivity(),
      ]);
      setSummary(s);
      setRecent(r || []);
      setActivity(a || []);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="ig-card p-4 h-20 animate-pulse bg-[#EFEFEA] dark:bg-[#1E1E1E]" />
          ))}
        </div>
        <div className="ig-card h-64 animate-pulse" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="ig-card p-6">
        <div className="flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-[#B42318] dark:text-[#F09A93] shrink-0 mt-0.5" />
          <div className="flex-1">
            <h2 className="text-sm font-semibold">Unable to load dashboard data</h2>
            <p className="mt-1 text-sm text-[#525252] dark:text-[#A1A1AA]">{error}</p>
            <button onClick={loadData} className="ig-btn-secondary mt-3">
              <RefreshCw className="w-3.5 h-3.5" />
              Retry
            </button>
          </div>
        </div>
      </div>
    );
  }

  const metrics = [
    { label: 'Total Invoices', value: summary?.totalInvoices ?? 0 },
    { label: 'Read Successfully', value: summary?.successfullyExtracted ?? 0 },
    { label: 'Needs a Look', value: summary?.pendingReview ?? 0, tone: 'amber' },
    { label: 'Approved', value: summary?.approved ?? 0, tone: 'green' },
    { label: 'Rejected', value: summary?.rejected ?? 0, tone: 'red' },
    { label: 'Possible Duplicates', value: summary?.potentialDuplicates ?? 0, tone: 'red' },
  ];

  const breakdown = Object.entries(summary?.statusBreakdown || {});
  const totalForChart = Math.max(
    1,
    breakdown.reduce((acc, [, v]) => acc + Number(v || 0), 0)
  );

  const barColor = (name) => {
    switch (name) {
      case 'Approved':
        return 'bg-[#1F6F4A] dark:bg-[#3D9970]';
      case 'Rejected':
        return 'bg-[#B42318] dark:bg-[#C94A40]';
      case 'Needs Review':
        return 'bg-[#B56B14] dark:bg-[#D99B42]';
      default:
        return 'bg-[#737373] dark:bg-[#71717A]';
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-[#171717] dark:text-[#EAEAEA]">
            Overview
          </h2>
          <p className="text-sm text-[#525252] dark:text-[#A1A1AA]">
            Upload supplier invoices, catch mistakes or duplicates, and approve what is safe to pay.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={loadData} className="ig-btn-secondary">
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
          <Link to="/upload" className="ig-btn-primary">
            <Upload className="w-3.5 h-3.5" />
            Upload Invoice
          </Link>
        </div>
      </div>

      {/* Simple 3-Step Flow */}
      <div className="ig-card px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-[#525252] dark:text-[#A1A1AA]">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span>
            <strong className="text-[#171717] dark:text-[#EAEAEA]">1. Upload</strong> a PDF or photo
          </span>
          <span className="text-[#A3A3A3] dark:text-[#525252]">→</span>
          <span>
            <strong className="text-[#171717] dark:text-[#EAEAEA]">2. Auto-check</strong> fields, math &amp; duplicates
          </span>
          <span className="text-[#A3A3A3] dark:text-[#525252]">→</span>
          <span>
            <strong className="text-[#171717] dark:text-[#EAEAEA]">3. Approve or Reject</strong> with confidence
          </span>
        </div>
        <Link to="/review-queue" className="font-medium text-[#1F6F4A] dark:text-[#7AD1A5] hover:underline whitespace-nowrap">
          Open Review Queue →
        </Link>
      </div>

      {/* Metrics Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        {metrics.map((m) => (
          <div key={m.label} className="ig-card p-4">
            <div className="text-xs font-medium text-[#525252] dark:text-[#A1A1AA]">{m.label}</div>
            <div
              className={`mt-1.5 text-2xl font-semibold tabular-nums ${
                m.tone === 'green' && m.value > 0
                  ? 'text-[#1F6F4A] dark:text-[#7AD1A5]'
                  : m.tone === 'amber' && m.value > 0
                  ? 'text-[#9A5B13] dark:text-[#F0B96B]'
                  : m.tone === 'red' && m.value > 0
                  ? 'text-[#9E2118] dark:text-[#F09A93]'
                  : 'text-[#171717] dark:text-[#EAEAEA]'
              }`}
            >
              {m.value}
            </div>
          </div>
        ))}
      </div>

      {/* Status Overview + Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Status Distribution Chart */}
        <div className="ig-card p-5 lg:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-[#171717] dark:text-[#EAEAEA]">
              Invoice Processing Overview
            </h3>
            <span className="text-xs text-[#737373] dark:text-[#A1A1AA]">
              By approval status
            </span>
          </div>

          {(summary?.totalInvoices ?? 0) === 0 ? (
            <EmptyState
              icon={FileText}
              title="No invoices processed yet"
              description="Upload your first supplier invoice PDF or scan to see live extraction and verification metrics."
              action={
                <Link to="/upload" className="ig-btn-primary">
                  <Upload className="w-3.5 h-3.5" />
                  Upload first invoice
                </Link>
              }
            />
          ) : (
            <div className="space-y-4">
              {breakdown.map(([label, count]) => {
                const pct = Math.round((Number(count || 0) / totalForChart) * 100);
                return (
                  <div key={label} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[#171717] dark:text-[#EAEAEA]">{label}</span>
                      <span className="text-[#525252] dark:text-[#A1A1AA] tabular-nums">
                        {count} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 w-full rounded bg-[#EFEFEA] dark:bg-[#2A2A2A] overflow-hidden">
                      <div
                        className={`h-full rounded transition-all ${barColor(label)}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}

              <div className="pt-3 border-t border-[#E5E5E0] dark:border-[#333333] grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                {Object.entries(summary?.verificationBreakdown || {}).map(([k, v]) => (
                  <div key={k}>
                    <div className="text-[#737373] dark:text-[#A1A1AA]">{k}</div>
                    <div className="mt-0.5 font-semibold text-[#171717] dark:text-[#EAEAEA] tabular-nums">
                      {v}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Recent Activity */}
        <div className="ig-card p-5 flex flex-col">
          <h3 className="text-sm font-semibold text-[#171717] dark:text-[#EAEAEA] mb-3">
            Recent Activity
          </h3>
          {activity.length === 0 ? (
            <p className="text-sm text-[#737373] dark:text-[#A1A1AA] py-6">
              Activity events will appear here as invoices are uploaded, extracted, verified, and reviewed.
            </p>
          ) : (
            <div className="space-y-3 overflow-y-auto max-h-72 pr-1">
              {activity.slice(0, 12).map((item) => (
                <div
                  key={item.id}
                  className="text-xs pb-3 border-b border-[#EFEFEA] dark:border-[#2A2A2A] last:border-b-0 last:pb-0"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-[#171717] dark:text-[#EAEAEA]">
                      {humanizeStatus(item.activityType)}
                    </span>
                    <span className="text-[11px] text-[#737373] dark:text-[#A1A1AA] whitespace-nowrap">
                      {formatDateTime(item.createdAt)}
                    </span>
                  </div>
                  <p className="mt-1 text-[#525252] dark:text-[#A1A1AA] leading-relaxed">
                    {item.description}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Recent Invoices Table */}
      <div className="ig-card overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E5E5E0] dark:border-[#333333] flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[#171717] dark:text-[#EAEAEA]">
            Recent Invoices
          </h3>
          <Link
            to="/invoices"
            className="inline-flex items-center gap-1 text-xs font-medium text-[#1F6F4A] dark:text-[#7AD1A5] hover:underline"
          >
            View all
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {recent.length === 0 ? (
          <EmptyState
            title="No invoices found"
            description="Once uploaded, your recent supplier invoices will appear in this table."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-[#F7F7F5] dark:bg-[#181818] text-xs font-medium text-[#525252] dark:text-[#A1A1AA] border-b border-[#E5E5E0] dark:border-[#333333]">
                <tr>
                  <th className="px-4 py-2.5">Invoice #</th>
                  <th className="px-4 py-2.5">Vendor</th>
                  <th className="px-4 py-2.5">Invoice Date</th>
                  <th className="px-4 py-2.5 text-right">Total</th>
                  <th className="px-4 py-2.5">
                    Reading
                    <InfoTooltip text="How well the document was read: Read OK (all key fields found), Partially Read (some fields missing), or Could Not Read." />
                  </th>
                  <th className="px-4 py-2.5">
                    Safety Check
                    <InfoTooltip text="Automated math, date, and duplicate checks: Ready to Approve, Needs a Look, Possible Duplicate, or Check Failed." />
                  </th>
                  <th className="px-4 py-2.5">
                    Decision
                    <InfoTooltip text="Final human decision by the accounts clerk: Waiting, Needs a Look, Approved, or Rejected." />
                  </th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFEFEA] dark:divide-[#2A2A2A]">
                {recent.map((inv) => (
                  <tr
                    key={inv.id}
                    className="hover:bg-[#FAFAF8] dark:hover:bg-[#232323] transition-colors"
                  >
                    <td className="px-4 py-3 font-medium text-[#171717] dark:text-[#EAEAEA] whitespace-nowrap">
                      {inv.invoiceNumber || <span className="text-[#9E2118] dark:text-[#F09A93]">Missing</span>}
                    </td>
                    <td className="px-4 py-3 text-[#171717] dark:text-[#EAEAEA]">
                      {inv.vendorName || inv.originalFileName}
                    </td>
                    <td className="px-4 py-3 text-[#525252] dark:text-[#A1A1AA] whitespace-nowrap">
                      {formatDate(inv.invoiceDate)}
                    </td>
                    <td className="px-4 py-3 text-right font-medium tabular-nums whitespace-nowrap">
                      {formatCurrency(inv.totalAmount, inv.currency)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={inv.extractionStatus} />
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={inv.verificationStatus} />
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={inv.approvalStatus} />
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <Link
                        to={`/invoices/${inv.id}`}
                        className="text-xs font-medium text-[#1F6F4A] dark:text-[#7AD1A5] hover:underline"
                      >
                        Review
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
