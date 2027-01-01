import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CopyCheck, AlertCircle, RefreshCw, CheckCircle2, XCircle } from 'lucide-react';
import { duplicateApi, extractErrorMessage, getCurrentActorName } from '../services/api';
import { StatusBadge } from '../components/StatusBadge';
import { EmptyState } from '../components/EmptyState';
import { formatCurrency, formatDate } from '../utils/format';

export function DuplicatesPage() {
  const [matches, setMatches] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [resolvingId, setResolvingId] = useState(null);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await duplicateApi.list(statusFilter || undefined);
      setMatches(data || []);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [statusFilter]);

  const resolve = async (id, resolutionStatus) => {
    setResolvingId(id);
    setError('');
    try {
      await duplicateApi.resolve(id, {
        resolutionStatus,
        resolvedBy: getCurrentActorName(),
        notes:
          resolutionStatus === 'CONFIRMED_DUPLICATE'
            ? 'Confirmed duplicate during side-by-side comparison.'
            : 'Verified as a separate legitimate invoice.',
      });
      load();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setResolvingId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Duplicate Detection</h2>
          <p className="text-sm text-[#525252] dark:text-[#A1A1AA]">
            Compare flagged invoice pairs side by side. InvoiceGate never deletes or auto-rejects duplicates without clerk confirmation.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="ig-input w-auto py-1.5 text-xs"
          >
            <option value="">All matches</option>
            <option value="OPEN">Open only</option>
            <option value="CONFIRMED_DUPLICATE">Confirmed duplicates</option>
            <option value="NOT_DUPLICATE">Marked not duplicate</option>
          </select>
          <button onClick={load} className="ig-btn-secondary">
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-[#F3CCC9] dark:border-[#522A28] bg-[#FCECEB] dark:bg-[#331B1A] p-3 flex items-center gap-2 text-sm text-[#9E2118] dark:text-[#F09A93]">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="ig-card p-8 text-center text-sm text-[#737373] dark:text-[#A1A1AA]">
          Checking duplicate matches...
        </div>
      ) : matches.length === 0 ? (
        <div className="ig-card">
          <EmptyState
            icon={CopyCheck}
            title="No potential duplicates detected"
            description="When two invoices share a normalized vendor + invoice number or identical file hash, they appear here for side-by-side review."
          />
        </div>
      ) : (
        <div className="space-y-4">
          {matches.map((m) => (
            <div key={m.id} className="ig-card p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-[#EFEFEA] dark:border-[#2A2A2A]">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold">Match #{m.id}</span>
                    <StatusBadge status={m.resolutionStatus} />
                  </div>
                  <p className="text-xs text-[#525252] dark:text-[#A1A1AA]">{m.matchReason}</p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={resolvingId === m.id}
                    onClick={() => resolve(m.id, 'NOT_DUPLICATE')}
                    className="ig-btn-secondary text-xs py-1.5"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Not Duplicate
                  </button>
                  <button
                    type="button"
                    disabled={resolvingId === m.id}
                    onClick={() => resolve(m.id, 'CONFIRMED_DUPLICATE')}
                    className="ig-btn-danger text-xs py-1.5"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    Confirm Duplicate
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {[
                  { label: 'Uploaded Invoice', inv: m.invoice },
                  { label: 'Matched Existing Invoice', inv: m.matchedInvoice },
                ].map(({ label, inv }) => (
                  <div
                    key={label}
                    className="rounded-md border border-[#E5E5E0] dark:border-[#333333] bg-[#FAFAF8] dark:bg-[#181818] p-4 space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#525252] dark:text-[#A1A1AA]">
                        {label}
                      </span>
                      <Link
                        to={`/invoices/${inv.id}`}
                        className="font-medium text-[#1F6F4A] dark:text-[#7AD1A5] hover:underline"
                      >
                        Open #{inv.id}
                      </Link>
                    </div>
                    <div className="grid grid-cols-2 gap-y-1.5 pt-1">
                      <span className="text-[#737373] dark:text-[#A1A1AA]">Vendor</span>
                      <span className="font-medium">{inv.vendorName || '—'}</span>
                      <span className="text-[#737373] dark:text-[#A1A1AA]">Invoice #</span>
                      <span className="font-medium">{inv.invoiceNumber || 'Missing'}</span>
                      <span className="text-[#737373] dark:text-[#A1A1AA]">Invoice Date</span>
                      <span>{formatDate(inv.invoiceDate)}</span>
                      <span className="text-[#737373] dark:text-[#A1A1AA]">Total Amount</span>
                      <span className="font-semibold tabular-nums">
                        {formatCurrency(inv.totalAmount, inv.currency)}
                      </span>
                      <span className="text-[#737373] dark:text-[#A1A1AA]">Uploaded</span>
                      <span>{formatDate(inv.createdAt)}</span>
                      <span className="text-[#737373] dark:text-[#A1A1AA]">Approval</span>
                      <span>
                        <StatusBadge status={inv.approvalStatus} />
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
