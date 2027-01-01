import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ClipboardCheck, AlertCircle, RefreshCw } from 'lucide-react';
import { reviewApi, extractErrorMessage } from '../services/api';
import { StatusBadge } from '../components/StatusBadge';
import { EmptyState } from '../components/EmptyState';
import { formatCurrency, formatDate } from '../utils/format';

export function ReviewQueuePage() {
  const [data, setData] = useState({ content: [], totalElements: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await reviewApi.getQueue({ page: 0, size: 50 });
      setData(res);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Review Queue</h2>
          <p className="text-sm text-[#525252] dark:text-[#A1A1AA]">
            Invoices flagged with duplicates, math mismatches, missing fields, or low confidence.
          </p>
        </div>
        <button onClick={load} className="ig-btn-secondary">
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh
        </button>
      </div>

      {error && (
        <div className="rounded-md border border-[#F3CCC9] dark:border-[#522A28] bg-[#FCECEB] dark:bg-[#331B1A] p-3 flex items-center gap-2 text-sm text-[#9E2118] dark:text-[#F09A93]">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="ig-card overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-[#737373] dark:text-[#A1A1AA]">
            Loading review queue...
          </div>
        ) : data.content.length === 0 ? (
          <EmptyState
            icon={ClipboardCheck}
            title="Review queue is clear"
            description="No invoices currently have unresolved verification issues."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-[#F7F7F5] dark:bg-[#181818] text-xs font-medium text-[#525252] dark:text-[#A1A1AA] border-b border-[#E5E5E0] dark:border-[#333333]">
                <tr>
                  <th className="px-4 py-2.5">Invoice #</th>
                  <th className="px-4 py-2.5">Vendor</th>
                  <th className="px-4 py-2.5 text-right">Total</th>
                  <th className="px-4 py-2.5">Issues Detected</th>
                  <th className="px-4 py-2.5">Uploaded</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFEFEA] dark:divide-[#2A2A2A]">
                {data.content.map((inv) => (
                  <tr key={inv.id} className="hover:bg-[#FAFAF8] dark:hover:bg-[#232323]">
                    <td className="px-4 py-3 font-medium whitespace-nowrap">
                      {inv.invoiceNumber || (
                        <span className="text-[#9E2118] dark:text-[#F09A93]">Missing</span>
                      )}
                    </td>
                    <td className="px-4 py-3">{inv.vendorName || inv.originalFileName}</td>
                    <td className="px-4 py-3 text-right font-medium tabular-nums whitespace-nowrap">
                      {formatCurrency(inv.totalAmount, inv.currency)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {(inv.issueLabels || []).length === 0 ? (
                          <span className="text-xs text-[#737373] dark:text-[#A1A1AA]">Manual review</span>
                        ) : (
                          inv.issueLabels.map((lbl) => (
                            <span
                              key={lbl}
                              className="inline-flex px-2 py-0.5 rounded text-[11px] font-medium bg-[#FEF4E4] text-[#9A5B13] border border-[#F3DCBA] dark:bg-[#332717] dark:text-[#F0B96B] dark:border-[#4F3B20]"
                            >
                              {lbl}
                            </span>
                          ))
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-[#525252] dark:text-[#A1A1AA] whitespace-nowrap">
                      {formatDate(inv.createdAt)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={inv.verificationStatus} />
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <Link
                        to={`/invoices/${inv.id}`}
                        className="text-xs font-medium text-[#1F6F4A] dark:text-[#7AD1A5] hover:underline"
                      >
                        Resolve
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
