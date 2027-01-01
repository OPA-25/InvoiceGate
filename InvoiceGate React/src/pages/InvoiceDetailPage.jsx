import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Save,
  ShieldCheck,
  RefreshCw,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Plus,
  Trash2,
  Download,
  ZoomIn,
  ZoomOut,
  ExternalLink,
  History,
  FileText,
} from 'lucide-react';
import { getCurrentActorName, invoiceApi, extractErrorMessage, setCurrentActorName } from '../services/api';
import { StatusBadge } from '../components/StatusBadge';
import { ConfirmModal } from '../components/ConfirmModal';
import { formatCurrency, formatDateTime, formatFileSize, humanizeStatus } from '../utils/format';
import { calculateLineTotal, recalculateFinancialTotals } from '../utils/invoiceMath';

function emptyLineItem() {
  return {
    description: '',
    quantity: 1,
    unitPrice: 0,
    taxRate: '',
    taxAmount: '',
    totalAmount: 0,
  };
}

function formatHistoryFieldName(fieldName) {
  if (!fieldName) return '—';
  const labels = {
    lineItems: 'Line Items',
    vendorName: 'Vendor Name',
    vendorAddress: 'Vendor Address',
    vendorEmail: 'Vendor Email',
    vendorPhone: 'Vendor Phone',
    taxRegistrationNumber: 'Tax / GST #',
    invoiceNumber: 'Invoice Number',
    invoiceDate: 'Invoice Date',
    dueDate: 'Due Date',
    purchaseOrderNumber: 'PO Number',
    currency: 'Currency',
    subtotal: 'Subtotal',
    discount: 'Discount',
    taxAmount: 'Tax Amount',
    totalAmount: 'Total Amount',
    amountDue: 'Amount Due',
  };
  return labels[fieldName] || humanizeStatus(fieldName);
}

function formatHistoryValue(fieldName, raw) {
  if (raw === null || raw === undefined || raw === '') return 'None';
  if (fieldName === 'lineItems' || (typeof raw === 'string' && raw.trim().startsWith('['))) {
    try {
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return raw;
      if (parsed.length === 0) return 'None (0 items)';
      return (
        <ul className="space-y-1">
          {parsed.map((item, idx) => (
            <li key={idx} className="leading-snug">
              <span className="font-medium">{item.description || `Item ${idx + 1}`}</span>
              {item.quantity != null && item.unitPrice != null && (
                <span className="text-[#737373] dark:text-[#A1A1AA]">
                  {' '}— {item.quantity} × {item.unitPrice}
                  {item.taxRate != null ? ` (+${item.taxRate}% tax)` : ''} ={' '}
                  <strong className="text-[#171717] dark:text-[#EAEAEA]">{item.totalAmount ?? '—'}</strong>
                </span>
              )}
            </li>
          ))}
        </ul>
      );
    } catch {
      return raw;
    }
  }
  return raw;
}

export function InvoiceDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [invoice, setInvoice] = useState(null);
  const [form, setForm] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyAction, setBusyAction] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [zoom, setZoom] = useState(100);
  const [activeTab, setActiveTab] = useState('details'); // details | checks | history | raw
  const [activityLogs, setActivityLogs] = useState([]);
  const [selectedIssue, setSelectedIssue] = useState(null);
  const [showTextHighlights, setShowTextHighlights] = useState(false);

  // Approval / Rejection modal state
  const [actionModal, setActionModal] = useState(null); // null | 'approve' | 'reject' | 'review'
  const [reviewerName, setReviewerName] = useState(getCurrentActorName);
  const [comments, setComments] = useState('');
  const [overrideReason, setOverrideReason] = useState('');

  const hydrate = useCallback((data) => {
    setInvoice(data);
    setActivityLogs(data.activityLogs || []);
    setForm({
      vendorName: data.vendorName || '',
      vendorAddress: data.vendorAddress || '',
      vendorEmail: data.vendorEmail || '',
      vendorPhone: data.vendorPhone || '',
      taxRegistrationNumber: data.taxRegistrationNumber || '',
      invoiceNumber: data.invoiceNumber || '',
      invoiceDate: data.invoiceDate || '',
      dueDate: data.dueDate || '',
      purchaseOrderNumber: data.purchaseOrderNumber || '',
      currency: data.currency || 'USD',
      subtotal: data.subtotal ?? '',
      discount: data.discount ?? '',
      taxAmount: data.taxAmount ?? '',
      totalAmount: data.totalAmount ?? '',
      amountDue: data.amountDue ?? '',
      items: (data.items || []).map((i) => ({ ...i })),
    });
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await invoiceApi.getById(id);
      hydrate(data);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [id, hydrate]);

  useEffect(() => {
    load();
  }, [load]);

  const openTab = async (tabId) => {
    setActiveTab(tabId);
    if (tabId !== 'history') return;
    try {
      const logs = await invoiceApi.getAuditLog(id);
      setActivityLogs(logs);
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  };

  const updateField = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const updateItem = (idx, key, value) => {
    setForm((prev) => {
      const next = [...prev.items];
      const item = { ...next[idx], [key]: value };
      if (key === 'quantity' || key === 'unitPrice') {
        item.totalAmount = calculateLineTotal(item, prev);
      }
      next[idx] = item;
      return { ...prev, items: next };
    });
  };

  const recalculateTotals = () => {
    setForm((prev) => {
      return recalculateFinancialTotals(prev);
    });
  };

  const toNullableNumber = (v) => {
    if (v === '' || v === null || v === undefined) return null;
    const n = Number(v);
    return Number.isNaN(n) ? null : n;
  };

  const handleSave = async (rerunVerification = true) => {
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const payload = {
        ...form,
        invoiceDate: form.invoiceDate || null,
        dueDate: form.dueDate || null,
        subtotal: toNullableNumber(form.subtotal),
        discount: toNullableNumber(form.discount),
        taxAmount: toNullableNumber(form.taxAmount),
        totalAmount: toNullableNumber(form.totalAmount),
        amountDue: toNullableNumber(form.amountDue),
        items: form.items
          .filter((i) => i.description && i.description.trim() !== '')
          .map((i, idx) => ({
            id: i.id || null,
            lineOrder: idx,
            description: i.description.trim(),
            quantity: toNullableNumber(i.quantity),
            unitPrice: toNullableNumber(i.unitPrice),
            taxRate: toNullableNumber(i.taxRate),
            taxAmount: toNullableNumber(i.taxAmount),
            totalAmount: toNullableNumber(i.totalAmount),
          })),
        changedBy: reviewerName || 'Accounts Clerk',
        rerunVerification,
      };
      const updated = await invoiceApi.update(id, payload);
      hydrate(updated);
      setNotice('Corrections saved and verification re-run.');
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleReExtract = async () => {
    setBusyAction('extract');
    setError('');
    setNotice('');
    try {
      const updated = await invoiceApi.extract(id, reviewerName);
      hydrate(updated);
      setNotice('Re-extraction and verification completed.');
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusyAction('');
    }
  };

  const handleReVerify = async () => {
    setBusyAction('verify');
    setError('');
    setNotice('');
    try {
      const updated = await invoiceApi.verify(id, reviewerName);
      hydrate(updated);
      setNotice('Verification rules re-run.');
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusyAction('');
    }
  };

  const hasCriticalIssues =
    invoice &&
    (invoice.verificationStatus === 'POTENTIAL_DUPLICATE' ||
      invoice.verificationStatus === 'VALIDATION_FAILED' ||
      (invoice.verificationResults || []).some(
        (r) => r.severity === 'CRITICAL' && r.status === 'FAIL'
      ));

  const submitAction = async () => {
    setBusyAction(actionModal);
    setError('');
    setNotice('');
    try {
      const payload = { reviewerName, comments, overrideReason };
      let updated;
      if (actionModal === 'approve') {
        updated = await invoiceApi.approve(id, payload);
        setActionModal(null);
        setComments('');
        setOverrideReason('');
        navigate('/upload', {
          state: {
            notice: `Invoice ${updated.invoiceNumber || '#' + id} approved. Ready to upload the next invoice.`,
          },
        });
        return;
      } else if (actionModal === 'reject') {
        updated = await invoiceApi.reject(id, payload);
        setActionModal(null);
        setComments('');
        setOverrideReason('');
        navigate('/upload', {
          state: {
            notice: `Invoice ${updated.invoiceNumber || '#' + id} rejected. Ready to upload the next invoice.`,
          },
        });
        return;
      } else {
        updated = await invoiceApi.requestReview(id, payload);
        setNotice('Invoice flagged for manual review.');
      }
      hydrate(updated);
      setActionModal(null);
      setComments('');
      setOverrideReason('');
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusyAction('');
    }
  };

  if (loading) {
    return (
      <div className="ig-card p-10 text-center text-sm text-[#737373] dark:text-[#A1A1AA]">
        Loading invoice details...
      </div>
    );
  }

  if (!invoice || !form) {
    return (
      <div className="ig-card p-6 space-y-3">
        <p className="text-sm text-[#9E2118] dark:text-[#F09A93]">
          {error || 'Invoice could not be found.'}
        </p>
        <Link to="/invoices" className="ig-btn-secondary">
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Invoices
        </Link>
      </div>
    );
  }

  const fileUrl = invoiceApi.fileUrl(invoice.id);
  const downloadUrl = invoiceApi.fileUrl(invoice.id, true);
  const isPdf = invoice.contentType === 'application/pdf';

  // Build dynamic field-level highlights from verification results and low confidence scores
  const issueChecks = (invoice.verificationResults || []).filter(
    (r) => r.status === 'FAIL' || r.status === 'WARNING'
  );
  const fieldIssues = {};
  const setFieldIssue = (key, level, message) => {
    if (!fieldIssues[key] || level === 'fail') {
      fieldIssues[key] = { level, message };
    }
  };
  for (const vr of issueChecks) {
    const level = vr.status === 'FAIL' ? 'fail' : 'warn';
    if (vr.checkType === 'MISSING_FIELDS') {
      if (!form.vendorName) setFieldIssue('vendorName', 'fail', 'Missing vendor name');
      if (!form.invoiceNumber) setFieldIssue('invoiceNumber', 'fail', 'Missing invoice number');
      if (!form.invoiceDate) setFieldIssue('invoiceDate', 'fail', 'Missing invoice date');
      if (form.totalAmount === '' || form.totalAmount === null)
        setFieldIssue('totalAmount', 'fail', 'Missing total amount');
      if (!form.currency) setFieldIssue('currency', 'fail', 'Missing currency');
    } else if (vr.checkType === 'DUPLICATE_CHECK') {
      setFieldIssue('vendorName', 'fail', 'Matches an existing invoice');
      setFieldIssue('invoiceNumber', 'fail', vr.message);
    } else if (vr.checkType === 'LINE_ITEM_MATH') {
      setFieldIssue('lineItems', level, vr.message);
    } else if (vr.checkType === 'FINANCIAL_TOTAL') {
      const msgLower = (vr.message || '').toLowerCase();
      if (msgLower.includes('sum of line items')) {
        setFieldIssue('subtotal', level, vr.expectedValue ? `Line items sum to ${vr.expectedValue}` : vr.message);
        setFieldIssue('lineItems', level, vr.message);
      } else if (msgLower.includes('subtotal is missing')) {
        setFieldIssue('subtotal', level, vr.message);
      } else {
        const currentTotal = Number(form.totalAmount);
        const expectedNum = Number(vr.expectedValue);
        const sameNumericValue =
          vr.expectedValue !== null &&
          vr.expectedValue !== undefined &&
          !Number.isNaN(currentTotal) &&
          !Number.isNaN(expectedNum) &&
          Math.abs(currentTotal - expectedNum) <= 0.001;
        if (!sameNumericValue) {
          setFieldIssue('totalAmount', level, vr.expectedValue ? `Expected ${vr.expectedValue}` : vr.message);
        }
        setFieldIssue('subtotal', level, vr.message);
      }
    } else if (vr.checkType === 'DATE_VALIDATION') {
      setFieldIssue('invoiceDate', level, vr.message);
      setFieldIssue('dueDate', level, vr.message);
    }
  }
  if (invoice.fieldConfidence) {
    for (const [k, score] of Object.entries(invoice.fieldConfidence)) {
      if (Number(score) > 0 && Number(score) < 0.75) {
        setFieldIssue(k, 'warn', `Low reading confidence (${Math.round(Number(score) * 100)}%) — verify on document`);
      }
    }
  }

  const fieldClass = (key, extra = '') => {
    const iss = fieldIssues[key];
    if (!iss) return `ig-input ${extra}`.trim();
    if (iss.level === 'fail') {
      return `ig-input ${extra} border-[#B42318] dark:border-[#C94A40] bg-[#FEF6F6] dark:bg-[#2A1918]`.trim();
    }
    return `ig-input ${extra} border-[#B56B14] dark:border-[#D99B42] bg-[#FEF9F0] dark:bg-[#2B2214]`.trim();
  };

  const focusIssueField = (vr) => {
    setSelectedIssue(vr);
    setActiveTab('details');
    const targetMap = {
      MISSING_FIELDS: !form.vendorName ? 'field-vendorName' : !form.invoiceNumber ? 'field-invoiceNumber' : !form.invoiceDate ? 'field-invoiceDate' : 'field-totalAmount',
      DUPLICATE_CHECK: 'field-invoiceNumber',
      LINE_ITEM_MATH: 'field-lineItems',
      FINANCIAL_TOTAL: 'field-totalAmount',
      DATE_VALIDATION: 'field-dueDate',
      AI_CONFIDENCE: 'field-vendorName',
    };
    const domId = targetMap[vr.checkType];
    if (domId) {
      setTimeout(() => {
        const el = document.getElementById(domId);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          el.focus?.();
        }
      }, 60);
    }
  };

  const getHighlightedLines = () => {
    if (!invoice.rawExtractedText) return [];
    const lines = invoice.rawExtractedText.split(/\r?\n/);
    const terms = [];
    if (form.invoiceNumber) terms.push(form.invoiceNumber);
    if (form.totalAmount) terms.push(String(form.totalAmount));
    if (form.subtotal) terms.push(String(form.subtotal));
    if (form.invoiceDate) terms.push(form.invoiceDate);
    if (form.dueDate) terms.push(form.dueDate);
    if (selectedIssue?.actualValue) terms.push(selectedIssue.actualValue);
    if (selectedIssue?.expectedValue) terms.push(selectedIssue.expectedValue);

    return lines.map((line, idx) => {
      const lower = line.toLowerCase();
      const matched =
        terms.some((t) => t && lower.includes(String(t).toLowerCase())) ||
        (selectedIssue?.checkType === 'FINANCIAL_TOTAL' && /total|tax|subtotal|amount|discount/i.test(line)) ||
        (selectedIssue?.checkType === 'DATE_VALIDATION' && /date|due/i.test(line)) ||
        (selectedIssue?.checkType === 'DUPLICATE_CHECK' && /invoice|inv/i.test(line));
      return { idx, line, matched };
    });
  };

  return (
    <div className="space-y-4">
      {/* Top Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <Link to="/invoices" className="ig-btn-secondary px-2.5 py-2 shrink-0" aria-label="Back">
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold truncate">
                {invoice.invoiceNumber || 'Untitled Invoice'}
              </h2>
              <StatusBadge status={invoice.verificationStatus} />
              <StatusBadge status={invoice.approvalStatus} />
              {invoice.extractionMode === 'DEMO_HEURISTIC' && (
                <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium border border-[#F3DCBA] dark:border-[#4F3B20] bg-[#FEF4E4] dark:bg-[#332717] text-[#9A5B13] dark:text-[#F0B96B]">
                  Demo heuristic (no Gemini key)
                </span>
              )}
            </div>
            <p className="text-xs text-[#737373] dark:text-[#A1A1AA] mt-0.5 truncate">
              {invoice.originalFileName} · {formatFileSize(invoice.fileSize)} · Uploaded{' '}
              {formatDateTime(invoice.createdAt)}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <details className="relative">
            <summary className="ig-btn-secondary text-xs cursor-pointer list-none">More actions</summary>
            <div className="absolute left-0 z-30 mt-1 w-44 ig-card p-2 flex flex-col gap-2">
              <button
                type="button"
                onClick={handleReExtract}
                disabled={Boolean(busyAction)}
                className="ig-btn-secondary text-xs"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${busyAction === 'extract' ? 'animate-spin' : ''}`} />
                Re-read Document
              </button>
              <button
                type="button"
                onClick={handleReVerify}
                disabled={Boolean(busyAction)}
                className="ig-btn-secondary text-xs"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Re-check Rules
              </button>
            </div>
          </details>
          <button
            type="button"
            onClick={() => handleSave(true)}
            disabled={saving}
            className="ig-btn-secondary text-xs"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : 'Save & Re-check'}
          </button>
          <button
            type="button"
            onClick={() => {
              setError('');
              setActionModal('reject');
            }}
            className="ig-btn-danger text-xs"
          >
            <XCircle className="w-3.5 h-3.5" />
            Reject
          </button>
          <button
            type="button"
            onClick={() => {
              setError('');
              setActionModal('approve');
            }}
            className="ig-btn-primary text-xs"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            Approve
          </button>
        </div>
      </div>

      {/* Notices */}
      {error && (
        <div className="rounded-md border border-[#F3CCC9] dark:border-[#522A28] bg-[#FCECEB] dark:bg-[#331B1A] p-3 text-sm text-[#9E2118] dark:text-[#F09A93]">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-md border border-[#CBE5D5] dark:border-[#294A38] bg-[#E9F5EE] dark:bg-[#192E23] p-3 text-sm text-[#17593A] dark:text-[#7AD1A5]">
          {notice}
        </div>
      )}

      {/* Extraction Warnings */}
      {(invoice.extractionWarnings || []).length > 0 && (
        <div className="rounded-md border border-[#F3DCBA] dark:border-[#4F3B20] bg-[#FEF4E4] dark:bg-[#332717] p-3 space-y-1">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#9A5B13] dark:text-[#F0B96B]">
            <AlertTriangle className="w-3.5 h-3.5" />
            Extraction warnings
          </div>
          <ul className="list-disc pl-5 text-xs text-[#9A5B13] dark:text-[#F0B96B] space-y-0.5">
            {invoice.extractionWarnings.map((w, idx) => (
              <li key={idx}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Plain-English Next Step Banner */}
      <div className="ig-card px-4 py-3 text-xs text-[#171717] dark:text-[#EAEAEA]">
        {invoice.approvalStatus === 'APPROVED' && (
          <span><strong>Approved:</strong> This invoice has been cleared for payment.</span>
        )}
        {invoice.approvalStatus === 'REJECTED' && (
          <span><strong>Rejected:</strong> This invoice has been marked as rejected.</span>
        )}
        {invoice.approvalStatus !== 'APPROVED' && invoice.approvalStatus !== 'REJECTED' && (
          <>
            {invoice.verificationStatus === 'POTENTIAL_DUPLICATE' && (
              <span><strong>Hold on — possible duplicate:</strong> Another invoice with the same vendor or number already exists. Compare them in the Checks tab or Duplicate Detection before paying.</span>
            )}
            {invoice.verificationStatus === 'VALIDATION_FAILED' && (
              <span><strong>Action needed:</strong> One or more required fields, dates, or totals did not match. Fix them below and click <em>Save &amp; Re-check</em>.</span>
            )}
            {invoice.verificationStatus === 'NEEDS_REVIEW' && (
              <span><strong>Quick look needed:</strong> Some fields had low reading confidence or missing breakdown. Compare them with the original document on the left.</span>
            )}
            {invoice.verificationStatus === 'SAFE_TO_REVIEW' && (
              <span><strong>Ready to approve:</strong> All automated math and duplicate checks passed. Confirm the fields against the original document, then click <strong>Approve</strong> or <strong>Reject</strong>.</span>
            )}
          </>
        )}
        {issueChecks.length > 0 && (
          <ul className="mt-2 space-y-1">
            {issueChecks.map((vr) => (
              <li key={vr.id || vr.checkType}>
                <button
                  type="button"
                  onClick={() => focusIssueField(vr)}
                  className={`text-left hover:underline ${
                    vr.status === 'FAIL'
                      ? 'text-[#9E2118] dark:text-[#F09A93]'
                      : 'text-[#9A5B13] dark:text-[#F0B96B]'
                  }`}
                >
                  • {vr.message}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Two-column Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* LEFT: Original Invoice Preview */}
        <div className="xl:col-span-5 ig-card overflow-hidden xl:sticky xl:top-20">
          <div className="px-4 py-2.5 border-b border-[#E5E5E0] dark:border-[#333333] flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#525252] dark:text-[#A1A1AA] truncate">
              Original Document
            </span>
            <div className="flex items-center gap-1">
              {!isPdf && (
                <>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.max(50, z - 25))}
                    className="p-1 rounded hover:bg-[#F2F2EE] dark:hover:bg-[#2A2A2A]"
                    title="Zoom out"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-[11px] tabular-nums w-9 text-center text-[#525252] dark:text-[#A1A1AA]">
                    {zoom}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.min(200, z + 25))}
                    className="p-1 rounded hover:bg-[#F2F2EE] dark:hover:bg-[#2A2A2A]"
                    title="Zoom in"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
              <a
                href={fileUrl}
                target="_blank"
                rel="noreferrer"
                className="p-1 rounded hover:bg-[#F2F2EE] dark:hover:bg-[#2A2A2A]"
                title="Open in new tab"
              >
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <a
                href={downloadUrl}
                className="p-1 rounded hover:bg-[#F2F2EE] dark:hover:bg-[#2A2A2A]"
                title="Download original"
              >
                <Download className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>

          <div className="bg-[#F2F2EE] dark:bg-[#141414] overflow-auto h-[640px] flex flex-col">
            {issueChecks.length > 0 && (
              <div className="px-3 py-2.5 border-b border-[#E5E5E0] dark:border-[#333333] bg-[#FEF9F0] dark:bg-[#241E14] space-y-2 shrink-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-[#9A5B13] dark:text-[#F0B96B] flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    {issueChecks.length} issue{issueChecks.length > 1 ? 's' : ''} — see the list above
                  </span>
                  {invoice.rawExtractedText && (
                    <button
                      type="button"
                      onClick={() => setShowTextHighlights((v) => !v)}
                      className="text-[11px] font-medium text-[#1F6F4A] dark:text-[#7AD1A5] hover:underline"
                    >
                      {showTextHighlights ? 'Show Document' : 'Highlight in Text'}
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="flex-1 overflow-auto flex items-start justify-center p-2">
              {showTextHighlights ? (
                <div className="w-full h-full overflow-auto rounded border border-[#E5E5E0] dark:border-[#333333] bg-white dark:bg-[#181818] p-3 font-mono text-[11px] space-y-0.5">
                  {getHighlightedLines().map(({ idx, line, matched }) => (
                    <div
                      key={idx}
                      className={`px-1.5 py-0.5 rounded whitespace-pre-wrap break-words ${
                        matched
                          ? 'bg-[#FEF0C7] text-[#7A4100] dark:bg-[#3D2E14] dark:text-[#FCD38D] font-semibold'
                          : 'text-[#525252] dark:text-[#A1A1AA]'
                      }`}
                    >
                      {line || ' '}
                    </div>
                  ))}
                </div>
              ) : isPdf ? (
                <iframe
                  src={fileUrl}
                  title={invoice.originalFileName}
                  className="w-full h-full rounded border border-[#E5E5E0] dark:border-[#333333] bg-white"
                />
              ) : (
                <img
                  src={fileUrl}
                  alt={invoice.originalFileName}
                  style={{ width: `${zoom}%` }}
                  className={`max-w-none rounded border ${
                    issueChecks.some((c) => c.status === 'FAIL')
                      ? 'border-[#B42318] ring-2 ring-[#B42318]/40'
                      : issueChecks.length > 0
                      ? 'border-[#B56B14] ring-2 ring-[#B56B14]/40'
                      : 'border-[#E5E5E0] dark:border-[#333333]'
                  }`}
                />
              )}
            </div>
          </div>
        </div>

        {/* RIGHT: Editable Fields, Verification Checks, Audit History */}
        <div className="xl:col-span-7 space-y-4">
          {/* Tabs */}
          <div className="flex items-center gap-1 border-b border-[#E5E5E0] dark:border-[#333333]">
            {[
              { id: 'details', label: 'Details', icon: FileText },
              {
                id: 'checks',
                label: `Checks (${(invoice.verificationResults || []).length})`,
                icon: ShieldCheck,
              },
              {
                id: 'history',
                label: `History (${activityLogs.length + (invoice.fieldHistory || []).length + (invoice.reviews || []).length})`,
                icon: History,
              },
              { id: 'raw', label: 'Document Text', icon: FileText },
            ].map(({ id: tabId, label, icon: Icon }) => (
              <button
                key={tabId}
                type="button"
                onClick={() => openTab(tabId)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border-b-2 -mb-px transition-colors ${
                  activeTab === tabId
                    ? 'border-[#1F6F4A] dark:border-[#3D9970] text-[#171717] dark:text-[#EAEAEA]'
                    : 'border-transparent text-[#525252] dark:text-[#A1A1AA] hover:text-[#171717] dark:hover:text-[#EAEAEA]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {label}
              </button>
            ))}
          </div>

          {activeTab === 'details' && (
            <div className="space-y-4">
              {/* Vendor Details */}
              <div className="ig-card p-4 space-y-3">
                <h3 className="text-sm font-semibold">Vendor Information</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2">
                    <label className="ig-label">Vendor Name *</label>
                    <input
                      id="field-vendorName"
                      className={fieldClass('vendorName')}
                      value={form.vendorName}
                      onChange={(e) => updateField('vendorName', e.target.value)}
                      placeholder="Supplier legal name"
                    />
                    {fieldIssues.vendorName && (
                      <p className="mt-1 text-[11px] text-[#9E2118] dark:text-[#F09A93]">
                        {fieldIssues.vendorName.message}
                      </p>
                    )}
                  </div>
                  <details className="sm:col-span-2">
                    <summary className="cursor-pointer text-xs font-medium">Contact and tax details</summary>
                    <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="sm:col-span-2">
                        <label className="ig-label">Vendor Address</label>
                        <input
                          className="ig-input"
                          value={form.vendorAddress}
                          onChange={(e) => updateField('vendorAddress', e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="ig-label">Email</label>
                        <input
                          className="ig-input"
                          value={form.vendorEmail}
                          onChange={(e) => updateField('vendorEmail', e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="ig-label">Phone</label>
                        <input
                          className="ig-input"
                          value={form.vendorPhone}
                          onChange={(e) => updateField('vendorPhone', e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="ig-label">GST / Tax Registration #</label>
                        <input
                          className="ig-input"
                          value={form.taxRegistrationNumber}
                          onChange={(e) => updateField('taxRegistrationNumber', e.target.value)}
                        />
                      </div>
                    </div>
                  </details>
                </div>
              </div>

              {/* Invoice Metadata */}
              <div className="ig-card p-4 space-y-3">
                <h3 className="text-sm font-semibold">Invoice Information</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="ig-label">Invoice Number *</label>
                    <input
                      id="field-invoiceNumber"
                      className={fieldClass('invoiceNumber')}
                      value={form.invoiceNumber}
                      onChange={(e) => updateField('invoiceNumber', e.target.value)}
                    />
                    {fieldIssues.invoiceNumber && (
                      <p className="mt-1 text-[11px] text-[#9E2118] dark:text-[#F09A93]">
                        {fieldIssues.invoiceNumber.message}
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="ig-label">Purchase Order #</label>
                    <input
                      className="ig-input"
                      value={form.purchaseOrderNumber}
                      onChange={(e) => updateField('purchaseOrderNumber', e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="ig-label">Invoice Date *</label>
                    <input
                      id="field-invoiceDate"
                      type="date"
                      className={fieldClass('invoiceDate')}
                      value={form.invoiceDate}
                      onChange={(e) => updateField('invoiceDate', e.target.value)}
                    />
                    {fieldIssues.invoiceDate && (
                      <p className="mt-1 text-[11px] text-[#9E2118] dark:text-[#F09A93]">
                        {fieldIssues.invoiceDate.message}
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="ig-label">Due Date</label>
                    <input
                      id="field-dueDate"
                      type="date"
                      className={fieldClass('dueDate')}
                      value={form.dueDate}
                      onChange={(e) => updateField('dueDate', e.target.value)}
                    />
                    {fieldIssues.dueDate && (
                      <p className="mt-1 text-[11px] text-[#9E2118] dark:text-[#F09A93]">
                        {fieldIssues.dueDate.message}
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="ig-label">Currency *</label>
                    <select
                      id="field-currency"
                      className={fieldClass('currency')}
                      value={form.currency}
                      onChange={(e) => updateField('currency', e.target.value)}
                    >
                      <option value="USD">USD</option>
                      <option value="INR">INR</option>
                      <option value="GBP">GBP</option>
                      <option value="EUR">EUR</option>
                      <option value="AUD">AUD</option>
                      <option value="CAD">CAD</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Line Items */}
              <div
                id="field-lineItems"
                className={`ig-card p-4 space-y-3 ${
                  fieldIssues.lineItems ? 'border-[#B42318] dark:border-[#C94A40]' : ''
                }`}
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold">Line Items</h3>
                  <button
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({ ...prev, items: [...prev.items, emptyLineItem()] }))
                    }
                    className="ig-btn-secondary py-1 px-2 text-xs"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add item
                  </button>
                </div>

                {form.items.length === 0 ? (
                  <p className="text-xs text-[#737373] dark:text-[#A1A1AA]">
                    No line items extracted. Click &ldquo;Add item&rdquo; to enter line items manually.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="text-[#525252] dark:text-[#A1A1AA] border-b border-[#E5E5E0] dark:border-[#333333]">
                        <tr>
                          <th className="py-2 pr-2 text-left">Description</th>
                          <th className="py-2 px-1 text-right w-16">Qty</th>
                          <th className="py-2 px-1 text-right w-24">Unit Price</th>
                          <th className="py-2 px-1 text-right w-24">Total</th>
                          <th className="py-2 pl-1 w-8"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EFEFEA] dark:divide-[#2A2A2A]">
                        {form.items.map((item, idx) => (
                          <tr key={idx}>
                            <td className="py-2 pr-2">
                              <input
                                className="ig-input py-1.5 text-xs"
                                value={item.description}
                                onChange={(e) => updateItem(idx, 'description', e.target.value)}
                                placeholder="Item description"
                              />
                            </td>
                            <td className="py-2 px-1">
                              <input
                                type="number"
                                step="any"
                                className="ig-input py-1.5 text-xs text-right tabular-nums"
                                value={item.quantity ?? ''}
                                onChange={(e) => updateItem(idx, 'quantity', e.target.value)}
                              />
                            </td>
                            <td className="py-2 px-1">
                              <input
                                type="number"
                                step="any"
                                className="ig-input py-1.5 text-xs text-right tabular-nums"
                                value={item.unitPrice ?? ''}
                                onChange={(e) => updateItem(idx, 'unitPrice', e.target.value)}
                              />
                            </td>
                            <td className="py-2 px-1">
                              <input
                                type="number"
                                step="any"
                                className="ig-input py-1.5 text-xs text-right tabular-nums"
                                value={item.totalAmount ?? ''}
                                onChange={(e) => updateItem(idx, 'totalAmount', e.target.value)}
                              />
                            </td>
                            <td className="py-2 pl-1 text-right">
                              <button
                                type="button"
                                onClick={() =>
                                  setForm((prev) => ({
                                    ...prev,
                                    items: prev.items.filter((_, i) => i !== idx),
                                  }))
                                }
                                className="p-1 text-[#737373] hover:text-[#9E2118]"
                                aria-label="Remove line item"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Financial Summary */}
              <div className="ig-card p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold">Financial Summary</h3>
                  <button
                    type="button"
                    onClick={recalculateTotals}
                    className="ig-btn-secondary py-1 px-2 text-xs"
                  >
                    Recalculate totals
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  <div>
                    <label className="ig-label">Subtotal</label>
                    <input
                      id="field-subtotal"
                      type="number"
                      step="any"
                      className={fieldClass('subtotal', 'text-right tabular-nums')}
                      value={form.subtotal}
                      onChange={(e) => updateField('subtotal', e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="ig-label">Discount</label>
                    <input
                      type="number"
                      step="any"
                      className="ig-input text-right tabular-nums"
                      value={form.discount}
                      onChange={(e) => updateField('discount', e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="ig-label">Tax</label>
                    <input
                      type="number"
                      step="any"
                      className="ig-input text-right tabular-nums"
                      value={form.taxAmount}
                      onChange={(e) => updateField('taxAmount', e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="ig-label">Total *</label>
                    <input
                      id="field-totalAmount"
                      type="number"
                      step="any"
                      className={fieldClass('totalAmount', 'text-right tabular-nums font-semibold')}
                      value={form.totalAmount}
                      onChange={(e) => updateField('totalAmount', e.target.value)}
                    />
                    {fieldIssues.totalAmount && (
                      <p className="mt-1 text-[11px] text-[#9E2118] dark:text-[#F09A93]">
                        {fieldIssues.totalAmount.message}
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="ig-label">Amount Due</label>
                    <input
                      type="number"
                      step="any"
                      className="ig-input text-right tabular-nums"
                      value={form.amountDue}
                      onChange={(e) => updateField('amountDue', e.target.value)}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'checks' && (
            <div className="space-y-4">
              <div className="ig-card divide-y divide-[#EFEFEA] dark:divide-[#2A2A2A]">
                {(invoice.verificationResults || []).length === 0 ? (
                  <div className="p-6 text-sm text-[#737373] dark:text-[#A1A1AA]">
                    No verification checks have run yet.
                  </div>
                ) : (
                  invoice.verificationResults.map((vr) => (
                    <div key={vr.id} className="p-4 flex items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold">
                            {humanizeStatus(vr.checkType)}
                          </span>
                          <StatusBadge status={vr.status} />
                        </div>
                        <p className="text-xs text-[#525252] dark:text-[#A1A1AA]">{vr.message}</p>
                        {(vr.expectedValue || vr.actualValue) && (
                          <p className="text-[11px] text-[#737373] dark:text-[#A1A1AA] tabular-nums">
                            Expected: {vr.expectedValue || '—'} · Actual: {vr.actualValue || '—'}
                          </p>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>

              {(invoice.duplicateMatches || []).length > 0 && (
                <div className="ig-card p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-semibold">Related Duplicate Matches</h4>
                    <Link
                      to="/duplicates"
                      className="text-xs font-medium text-[#1F6F4A] dark:text-[#7AD1A5] hover:underline"
                    >
                      Open Duplicate Detection
                    </Link>
                  </div>
                  {invoice.duplicateMatches.map((m) => {
                    const other = m.invoice.id === invoice.id ? m.matchedInvoice : m.invoice;
                    return (
                      <div
                        key={m.id}
                        className="flex items-center justify-between gap-3 p-2.5 rounded border border-[#E5E5E0] dark:border-[#333333] text-xs"
                      >
                        <div>
                          <div className="font-medium">
                            Invoice #{other.id} ({other.invoiceNumber || 'no #'}) —{' '}
                            {formatCurrency(other.totalAmount, other.currency)}
                          </div>
                          <div className="text-[#737373] dark:text-[#A1A1AA]">{m.matchReason}</div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <StatusBadge status={m.resolutionStatus} />
                          <Link
                            to={`/invoices/${other.id}`}
                            className="text-[#1F6F4A] dark:text-[#7AD1A5] hover:underline"
                          >
                            View
                          </Link>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {activeTab === 'history' && (
            <div className="space-y-4">
              <div className="ig-card p-4 space-y-3">
                <h4 className="text-sm font-semibold">Activity Log</h4>
                {activityLogs.length === 0 ? (
                  <p className="text-xs text-[#737373] dark:text-[#A1A1AA]">No activity has been recorded yet.</p>
                ) : (
                  <div className="space-y-2.5">
                    {activityLogs.map((entry) => (
                      <div
                        key={entry.id}
                        className="p-3 rounded border border-[#E5E5E0] dark:border-[#333333] text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <span className="font-semibold">{entry.activityType.replace(/_/g, ' ')}</span>
                          <span className="whitespace-nowrap text-[#737373] dark:text-[#A1A1AA]">
                            {formatDateTime(entry.createdAt)}
                          </span>
                        </div>
                        <p className="text-[#525252] dark:text-[#A1A1AA]">{entry.description}</p>
                        <p className="text-[#737373] dark:text-[#A1A1AA]">By {entry.actorName || 'Unknown clerk'}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="ig-card p-4 space-y-3">
                <h4 className="text-sm font-semibold">Review Decisions</h4>
                {(invoice.reviews || []).length === 0 ? (
                  <p className="text-xs text-[#737373] dark:text-[#A1A1AA]">
                    No approval or rejection decisions recorded yet.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {invoice.reviews.map((r) => (
                      <div
                        key={r.id}
                        className="p-3 rounded border border-[#E5E5E0] dark:border-[#333333] text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold">
                            {humanizeStatus(r.action)} · {r.reviewerName}
                          </span>
                          <span className="text-[#737373] dark:text-[#A1A1AA]">
                            {formatDateTime(r.createdAt)}
                          </span>
                        </div>
                        {r.comments && <p className="text-[#525252] dark:text-[#A1A1AA]">{r.comments}</p>}
                        {r.overrideReason && (
                          <p className="text-[#9A5B13] dark:text-[#F0B96B]">
                            Override reason: {r.overrideReason}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="ig-card p-4 space-y-3">
                <h4 className="text-sm font-semibold">Field Edit Audit Trail</h4>
                {(invoice.fieldHistory || []).length === 0 ? (
                  <p className="text-xs text-[#737373] dark:text-[#A1A1AA]">
                    No manual corrections have been made yet.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="text-[#525252] dark:text-[#A1A1AA] border-b border-[#E5E5E0] dark:border-[#333333]">
                        <tr>
                          <th className="py-2 pr-2">Field</th>
                          <th className="py-2 px-2">Original</th>
                          <th className="py-2 px-2">Corrected</th>
                          <th className="py-2 px-2">By</th>
                          <th className="py-2 pl-2 text-right">When</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EFEFEA] dark:divide-[#2A2A2A]">
                        {invoice.fieldHistory.map((h) => (
                          <tr key={h.id}>
                            <td className="py-2 pr-2 font-medium whitespace-nowrap align-top">
                              {formatHistoryFieldName(h.fieldName)}
                            </td>
                            <td className="py-2 px-2 text-[#737373] dark:text-[#A1A1AA] align-top">
                              {formatHistoryValue(h.fieldName, h.originalValue)}
                            </td>
                            <td className="py-2 px-2 align-top">
                              {formatHistoryValue(h.fieldName, h.correctedValue)}
                            </td>
                            <td className="py-2 px-2 whitespace-nowrap align-top">{h.changedBy}</td>
                            <td className="py-2 pl-2 text-right whitespace-nowrap text-[#737373] dark:text-[#A1A1AA] align-top">
                              {formatDateTime(h.changedAt)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'raw' && (
            <div className="ig-card p-4">
              <pre className="text-xs whitespace-pre-wrap break-words font-mono text-[#525252] dark:text-[#A1A1AA] max-h-[540px] overflow-auto">
                {invoice.rawExtractedText || 'No raw text was extracted from this document.'}
              </pre>
            </div>
          )}
        </div>
      </div>

      {/* Approve / Reject / Review Modal */}
      <ConfirmModal
        open={Boolean(actionModal)}
        title={
          actionModal === 'approve'
            ? 'Approve Invoice'
            : actionModal === 'reject'
            ? 'Reject Invoice'
            : 'Request Manual Review'
        }
        description={
          actionModal === 'approve'
            ? hasCriticalIssues
              ? 'Warning: this invoice has unresolved critical verification issues. An explicit override reason is required.'
              : 'Confirm that you have visually checked the extracted values against the original invoice.'
            : 'Provide a clear reason for rejecting this invoice.'
        }
        confirmLabel={
          actionModal === 'approve' ? 'Confirm Approval' : actionModal === 'reject' ? 'Confirm Rejection' : 'Submit'
        }
        danger={actionModal === 'reject'}
        loading={Boolean(busyAction)}
        onConfirm={submitAction}
        onClose={() => setActionModal(null)}
      >
        <div className="space-y-3">
          <div>
            <label className="ig-label">Reviewer name</label>
            <input
              className="ig-input"
              value={reviewerName}
              onChange={(e) => {
                setReviewerName(e.target.value);
                setCurrentActorName(e.target.value);
              }}
            />
          </div>
          {actionModal === 'approve' && hasCriticalIssues && (
            <div>
              <label className="ig-label">Mandatory override reason *</label>
              <textarea
                className="ig-input"
                rows={2}
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                placeholder="Explain why this invoice is being approved despite critical warnings..."
              />
            </div>
          )}
          <div>
            <label className="ig-label">
              Comments {actionModal === 'reject' ? '*' : '(optional)'}
            </label>
            <textarea
              className="ig-input"
              rows={2}
              value={comments}
              onChange={(e) => setComments(e.target.value)}
              placeholder={
                actionModal === 'reject'
                  ? 'Reason for rejecting this invoice...'
                  : 'Notes for the audit log...'
              }
            />
          </div>
        </div>
      </ConfirmModal>
    </div>
  );
}
