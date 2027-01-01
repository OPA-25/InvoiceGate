import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, Trash2, Upload, FileArchive, Eye, ChevronLeft, ChevronRight, AlertCircle, Calendar, MoreVertical } from 'lucide-react';
import { invoiceApi, extractErrorMessage, getCurrentActorName } from '../services/api';
import { StatusBadge } from '../components/StatusBadge';
import { InfoTooltip } from '../components/InfoTooltip';
import { EmptyState } from '../components/EmptyState';
import { ConfirmModal } from '../components/ConfirmModal';
import { formatCurrency, formatDate } from '../utils/format';

function canSelectForBulkAction(invoice) {
  return invoice.approvalStatus !== 'APPROVED' && invoice.approvalStatus !== 'REJECTED';
}

function canBulkApprove(invoice) {
  return invoice.verificationStatus === 'SAFE_TO_REVIEW' && invoice.approvalStatus === 'PENDING';
}

function getCurrentMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function getInvoiceMonth(invoice) {
  if (!invoice.createdAt) return 'unknown';
  const uploadedAt = new Date(invoice.createdAt);
  if (Number.isNaN(uploadedAt.getTime())) return 'unknown';
  return `${uploadedAt.getFullYear()}-${String(uploadedAt.getMonth() + 1).padStart(2, '0')}`;
}

function formatMonthLabel(month) {
  if (month === 'unknown') return 'Month not set';
  const [year, monthNumber] = month.split('-').map(Number);
  return new Date(year, monthNumber - 1, 1).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });
}

export function InvoicesPage() {
  const [data, setData] = useState({ content: [], page: 0, totalPages: 0, totalElements: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [search, setSearch] = useState('');
  const [approvalStatus, setApprovalStatus] = useState('');
  const [extractionStatus, setExtractionStatus] = useState('');
  const [duplicateOnly, setDuplicateOnly] = useState(false);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [invoiceMonth, setInvoiceMonth] = useState(getCurrentMonth);
  const [page, setPage] = useState(0);

  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkAction, setBulkAction] = useState('');
  const [bulkComment, setBulkComment] = useState('');
  const [bulkCommentError, setBulkCommentError] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const fromDateRef = useRef(null);
  const toDateRef = useRef(null);

  const openPicker = (ref) => {
    if (!ref.current) return;
    if (typeof ref.current.showPicker === 'function') {
      ref.current.showPicker();
    } else {
      ref.current.focus();
    }
  };

  const fetchInvoices = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = {
        page,
        size: 10,
        sortBy: 'createdAt',
        sortDir: 'desc',
      };
      if (search.trim()) params.search = search.trim();
      if (approvalStatus) params.approvalStatus = approvalStatus;
      if (extractionStatus) params.extractionStatus = extractionStatus;
      if (duplicateOnly) params.duplicateOnly = true;
      if (invoiceMonth) {
        const [year, month] = invoiceMonth.split('-').map(Number);
        params.uploadedFrom = new Date(year, month - 1, 1).toISOString();
        params.uploadedBefore = new Date(year, month, 1).toISOString();
      } else {
        if (dateFrom) params.dateFrom = dateFrom;
        if (dateTo) params.dateTo = dateTo;
      }

      const res = await invoiceApi.list(params);
      setData(res);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [page, search, approvalStatus, extractionStatus, duplicateOnly, dateFrom, dateTo, invoiceMonth]);

  useEffect(() => {
    const t = setTimeout(fetchInvoices, 180);
    return () => clearTimeout(t);
  }, [fetchInvoices]);

  useEffect(() => {
    setSelectedIds([]);
  }, [page, search, approvalStatus, extractionStatus, duplicateOnly, dateFrom, dateTo, invoiceMonth]);

  const selectableRows = data.content.filter(canSelectForBulkAction);
  const selectedInvoices = data.content.filter(
    (invoice) => selectedIds.includes(invoice.id) && canSelectForBulkAction(invoice)
  );
  const approvableInvoices = selectedInvoices.filter(canBulkApprove);
  const allSelectableSelected =
    selectableRows.length > 0 && selectableRows.every((invoice) => selectedIds.includes(invoice.id));

  const toggleInvoiceSelection = (invoiceId) => {
    setSelectedIds((current) =>
      current.includes(invoiceId)
        ? current.filter((id) => id !== invoiceId)
        : [...current, invoiceId]
    );
  };

  const togglePageSelection = (checked) => {
    setSelectedIds((current) => {
      const currentPageIds = new Set(data.content.map((invoice) => invoice.id));
      const otherPageIds = current.filter((id) => !currentPageIds.has(id));
      return checked ? [...otherPageIds, ...selectableRows.map((invoice) => invoice.id)] : otherPageIds;
    });
  };

  const handleBulkAction = async () => {
    const targets = bulkAction === 'approve'
      ? selectedInvoices.filter(canBulkApprove)
      : selectedInvoices;
    if (!targets.length) return;
    if (bulkAction === 'reject' && !bulkComment.trim()) {
      setBulkCommentError('Enter a reason to reject the selected invoices.');
      return;
    }

    setBulkBusy(true);
    setError('');
    setNotice('');
    setBulkCommentError('');
    const payload = {
      reviewerName: getCurrentActorName(),
      comments: bulkAction === 'reject' ? bulkComment.trim() : 'Bulk approved from the invoices list.',
      overrideReason: '',
    };

    try {
      const results = await Promise.allSettled(
        targets.map((invoice) =>
          bulkAction === 'approve'
            ? invoiceApi.approve(invoice.id, payload)
            : invoiceApi.reject(invoice.id, payload)
        )
      );
      const failures = results.flatMap((result, index) =>
        result.status === 'rejected'
          ? [`${targets[index].invoiceNumber || `#${targets[index].id}`}: ${extractErrorMessage(result.reason)}`]
          : []
      );
      const succeeded = results.length - failures.length;
      setSelectedIds([]);
      setBulkAction('');
      setBulkComment('');
      setBulkCommentError('');
      await fetchInvoices();

      if (failures.length > 0) {
        setError(`${succeeded} completed; ${failures.length} failed. ${failures.join(' ')}`);
      } else {
        setNotice(`${succeeded} invoice${succeeded === 1 ? '' : 's'} ${bulkAction === 'approve' ? 'approved' : 'rejected'}.`);
      }
    } finally {
      setBulkBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await invoiceApi.remove(deleteTarget.id);
      setDeleteTarget(null);
      setSelectedIds([]);
      await fetchInvoices();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  const groupedInvoices = data.content.reduce((groups, invoice) => {
    const month = getInvoiceMonth(invoice);
    if (!groups[month]) groups[month] = [];
    groups[month].push(invoice);
    return groups;
  }, {});
  const monthGroups = Object.entries(groupedInvoices).sort(([monthA], [monthB]) => {
    if (monthA === 'unknown') return 1;
    if (monthB === 'unknown') return -1;
    return monthB.localeCompare(monthA);
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Invoices</h2>
          <p className="text-sm text-[#525252] dark:text-[#A1A1AA]">
            Search, filter, review, and manage all uploaded supplier invoices.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link to="/upload?mode=bulk" className="ig-btn-secondary">
            <FileArchive className="w-3.5 h-3.5" />
            Bulk ZIP
          </Link>
          <Link to="/upload" className="ig-btn-primary">
            <Upload className="w-3.5 h-3.5" />
            Upload Invoice
          </Link>
        </div>
      </div>

      {/* Filters */}
      <div className="ig-card p-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-7 gap-3">
        <div className="lg:col-span-2">
          <label className="ig-label">Search vendor or invoice #</label>
          <div className="relative">
            <Search className="w-4 h-4 text-[#737373] absolute left-2.5 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(0);
              }}
              className="ig-input pl-8"
              placeholder="e.g. Metro Water or INV-2026"
            />
          </div>
        </div>

        <div>
          <label className="ig-label">Approval status</label>
          <select
            value={approvalStatus}
            onChange={(e) => {
              setApprovalStatus(e.target.value);
              setPage(0);
            }}
            className="ig-input"
          >
            <option value="">All</option>
            <option value="PENDING">Pending</option>
            <option value="NEEDS_REVIEW">Needs Review</option>
            <option value="APPROVED">Approved</option>
            <option value="REJECTED">Rejected</option>
          </select>
        </div>

        <div>
          <label className="ig-label">Extraction status</label>
          <select
            value={extractionStatus}
            onChange={(e) => {
              setExtractionStatus(e.target.value);
              setPage(0);
            }}
            className="ig-input"
          >
            <option value="">All</option>
            <option value="COMPLETED">Completed</option>
            <option value="PARTIAL">Partial</option>
            <option value="FAILED">Failed</option>
            <option value="PENDING">Pending</option>
          </select>
        </div>

        <div>
          <label className="ig-label">From date</label>
          <div className="relative">
            <input
              ref={fromDateRef}
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setInvoiceMonth('');
                setPage(0);
              }}
              className="ig-input pr-8"
            />
            <button
              type="button"
              onClick={() => openPicker(fromDateRef)}
              aria-label="Open From date calendar"
              className="absolute right-2.5 top-2.5 text-[#737373] hover:text-[#171717] dark:text-[#A1A1AA] dark:hover:text-[#EAEAEA]"
            >
              <Calendar className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div>
          <label className="ig-label">To date</label>
          <div className="relative">
            <input
              ref={toDateRef}
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setInvoiceMonth('');
                setPage(0);
              }}
              className="ig-input pr-8"
            />
            <button
              type="button"
              onClick={() => openPicker(toDateRef)}
              aria-label="Open To date calendar"
              className="absolute right-2.5 top-2.5 text-[#737373] hover:text-[#171717] dark:text-[#A1A1AA] dark:hover:text-[#EAEAEA]"
            >
              <Calendar className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div>
          <label className="ig-label">Uploaded month</label>
          <input
            type="month"
            value={invoiceMonth}
            onChange={(e) => {
              setInvoiceMonth(e.target.value);
              setDateFrom('');
              setDateTo('');
              setPage(0);
            }}
            className="ig-input"
          />
        </div>

        <div className="md:col-span-2 lg:col-span-7 flex items-center justify-between pt-1">
          <label className="inline-flex items-center gap-2 text-xs text-[#525252] dark:text-[#A1A1AA] cursor-pointer">
            <input
              type="checkbox"
              checked={duplicateOnly}
              onChange={(e) => {
                setDuplicateOnly(e.target.checked);
                setPage(0);
              }}
              className="rounded border-[#D4D4CE] dark:border-[#3A3A3A]"
            />
            Show potential duplicates only
          </label>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setApprovalStatus('');
              setExtractionStatus('');
              setDuplicateOnly(false);
              setDateFrom('');
              setDateTo('');
              setInvoiceMonth(getCurrentMonth());
              setPage(0);
              setSelectedIds([]);
            }}
            className="text-xs text-[#525252] dark:text-[#A1A1AA] hover:text-[#171717] dark:hover:text-[#EAEAEA]"
          >
            Reset filters
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-[#F3CCC9] dark:border-[#522A28] bg-[#FCECEB] dark:bg-[#331B1A] p-3 flex items-center gap-2 text-sm text-[#9E2118] dark:text-[#F09A93]">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="rounded-md border border-[#CBE5D5] dark:border-[#294A38] bg-[#E9F5EE] dark:bg-[#192E23] p-3 text-sm text-[#17593A] dark:text-[#7AD1A5]">
          {notice}
        </div>
      )}

      <div className="ig-card flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-[#525252] dark:text-[#A1A1AA]">
          {selectedInvoices.length
            ? `${selectedInvoices.length} invoice${selectedInvoices.length === 1 ? '' : 's'} selected`
            : 'Select invoice rows to run a bulk action.'}
          {selectedInvoices.length > approvableInvoices.length && (
            <span> Bulk approve is limited to pending invoices marked Ready to Approve.</span>
          )}
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={approvableInvoices.length === 0 || bulkBusy}
            onClick={() => {
              setBulkCommentError('');
              setBulkAction('approve');
            }}
            className="ig-btn-primary text-xs"
          >
            Bulk approve ({approvableInvoices.length})
          </button>
          <button
            type="button"
            disabled={selectedInvoices.length === 0 || bulkBusy}
            onClick={() => {
              setBulkComment('');
              setBulkCommentError('');
              setBulkAction('reject');
            }}
            className="ig-btn-danger text-xs"
          >
            Bulk reject ({selectedInvoices.length})
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="ig-card overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-[#737373] dark:text-[#A1A1AA]">
            Loading invoices...
          </div>
        ) : data.content.length === 0 ? (
          <EmptyState
            title="No matching invoices"
            description="Try clearing your filters or upload a new invoice."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-[#F7F7F5] dark:bg-[#181818] text-xs font-medium text-[#525252] dark:text-[#A1A1AA] border-b border-[#E5E5E0] dark:border-[#333333]">
                <tr>
                  <th className="px-4 py-2.5">
                    <input
                      type="checkbox"
                      checked={allSelectableSelected}
                      disabled={selectableRows.length === 0}
                      onChange={(e) => togglePageSelection(e.target.checked)}
                      aria-label="Select all invoices on this page"
                      className="rounded border-[#D4D4CE] dark:border-[#3A3A3A]"
                    />
                  </th>
                  <th className="px-4 py-2.5">Invoice #</th>
                  <th className="px-4 py-2.5">Vendor</th>
                  <th className="px-4 py-2.5">Invoice Date</th>
                  <th className="px-4 py-2.5 text-right">Total</th>
                  <th className="px-4 py-2.5">
                    Extraction
                    <InfoTooltip text="How well the document was read: Read OK (all key fields found), Partially Read (some fields missing), or Could Not Read." />
                  </th>
                  <th className="px-4 py-2.5">
                    Verification
                    <InfoTooltip text="Automated math, date, and duplicate checks: Ready to Approve, Needs a Look, Possible Duplicate, or Check Failed." />
                  </th>
                  <th className="px-4 py-2.5">
                    Approval
                    <InfoTooltip text="Final human decision by the accounts clerk: Waiting, Needs a Look, Approved, or Rejected." />
                  </th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFEFEA] dark:divide-[#2A2A2A]">
                {monthGroups.map(([month, invoices]) => (
                  <React.Fragment key={month}>
                    <tr className="bg-[#F7F7F5] dark:bg-[#181818]">
                      <td
                        colSpan={9}
                        className="px-4 py-2 text-xs font-semibold uppercase tracking-wide text-[#525252] dark:text-[#A1A1AA]"
                      >
                        {formatMonthLabel(month)}
                      </td>
                    </tr>
                    {invoices.map((inv) => {
                      const isFinalized = inv.approvalStatus === 'APPROVED' || inv.approvalStatus === 'REJECTED';
                      return (
                        <tr key={inv.id} className="hover:bg-[#FAFAF8] dark:hover:bg-[#232323]">
                          <td className="px-4 py-3">
                            <input
                              type="checkbox"
                              checked={selectedIds.includes(inv.id)}
                              disabled={!canSelectForBulkAction(inv)}
                              onChange={() => toggleInvoiceSelection(inv.id)}
                              aria-label={`Select invoice ${inv.invoiceNumber || inv.id}`}
                              className="rounded border-[#D4D4CE] dark:border-[#3A3A3A]"
                            />
                          </td>
                          <td className="px-4 py-3 font-medium whitespace-nowrap">
                            {inv.invoiceNumber || (
                              <span className="text-[#9E2118] dark:text-[#F09A93]">Missing</span>
                            )}
                          </td>
                          <td className="px-4 py-3">{inv.vendorName || inv.originalFileName}</td>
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
                            <details className="relative inline-block text-left">
                              <summary
                                aria-label={`Actions for invoice ${inv.invoiceNumber || inv.id}`}
                                className="inline-flex cursor-pointer list-none rounded p-1 text-[#737373] hover:bg-[#F2F2EE] hover:text-[#171717] dark:text-[#A1A1AA] dark:hover:bg-[#2A2A2A] dark:hover:text-[#EAEAEA]"
                              >
                                <MoreVertical className="w-4 h-4" />
                              </summary>
                              <div className="absolute right-0 z-20 mt-1 min-w-32 rounded-md border border-[#E5E5E0] bg-white p-1 shadow-lg dark:border-[#333333] dark:bg-[#1E1E1E]">
                                <Link
                                  to={`/invoices/${inv.id}`}
                                  className="flex items-center gap-2 rounded px-3 py-2 text-xs hover:bg-[#F2F2EE] dark:hover:bg-[#2A2A2A]"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  View
                                </Link>
                                {!isFinalized && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.currentTarget.closest('details').open = false;
                                      setDeleteTarget(inv);
                                    }}
                                    className="flex w-full items-center gap-2 rounded px-3 py-2 text-left text-xs text-[#9E2118] hover:bg-[#FCECEB] dark:text-[#F09A93] dark:hover:bg-[#331B1A]"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    Delete
                                  </button>
                                )}
                              </div>
                            </details>
                          </td>
                        </tr>
                      );
                    })}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {data.totalPages > 0 && (
          <div className="px-4 py-3 border-t border-[#E5E5E0] dark:border-[#333333] flex items-center justify-between text-xs text-[#525252] dark:text-[#A1A1AA]">
            <span>
              {data.totalElements} invoice(s) · Page {data.page + 1} of {data.totalPages}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={page === 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                className="ig-btn-secondary py-1 px-2 text-xs"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Prev
              </button>
              <button
                type="button"
                disabled={page + 1 >= data.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="ig-btn-secondary py-1 px-2 text-xs"
              >
                Next
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete invoice?"
        description={`This will permanently delete "${deleteTarget?.invoiceNumber || deleteTarget?.originalFileName}" and its stored file from the server.`}
        confirmLabel="Delete invoice"
        danger
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onClose={() => setDeleteTarget(null)}
      />
      <ConfirmModal
        open={Boolean(bulkAction)}
        title={bulkAction === 'approve' ? 'Approve selected invoices?' : 'Reject selected invoices?'}
        description={
          bulkAction === 'approve'
            ? `${approvableInvoices.length} selected invoice${approvableInvoices.length === 1 ? '' : 's'} meet both requirements: verification is Ready to Approve and approval is Waiting. Other selected rows will not be approved.`
            : `This will reject ${selectedInvoices.length} selected invoice${selectedInvoices.length === 1 ? '' : 's'}. The reason below will be recorded for each invoice.`
        }
        confirmLabel={bulkAction === 'approve' ? 'Approve invoices' : 'Reject invoices'}
        danger={bulkAction === 'reject'}
        loading={bulkBusy}
        onConfirm={handleBulkAction}
        onClose={() => {
          if (!bulkBusy) {
            setBulkAction('');
            setBulkCommentError('');
          }
        }}
      >
        {bulkAction === 'reject' && (
          <div>
            <label htmlFor="bulk-reject-reason" className="ig-label">Rejection reason *</label>
            <textarea
              id="bulk-reject-reason"
              value={bulkComment}
              onChange={(e) => {
                setBulkComment(e.target.value);
                setBulkCommentError('');
              }}
              rows={3}
              className="ig-input"
              placeholder="Enter the reason to record for all selected invoices."
              required
            />
            {bulkCommentError && (
              <p className="mt-1 text-xs text-[#9E2118] dark:text-[#F09A93]">{bulkCommentError}</p>
            )}
          </div>
        )}
      </ConfirmModal>
    </div>
  );
}
