import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { UploadCloud, FileText, FileArchive, X, CheckCircle2, AlertCircle, Loader2, ChevronDown, ChevronUp } from 'lucide-react';
import JSZip from 'jszip';
import { getCurrentActorName, invoiceApi, extractErrorMessage, setCurrentActorName } from '../services/api';
import { formatCurrency, formatDate, formatDateTime, formatFileSize, humanizeStatus } from '../utils/format';

const ALLOWED_TYPES = ['application/pdf', 'image/png', 'image/jpeg'];
const ALLOWED_EXT = ['.pdf', '.png', '.jpg', '.jpeg'];
const MAX_BYTES = 15 * 1024 * 1024;
const MAX_ZIP_BYTES = 100 * 1024 * 1024;
const MAX_ZIP_INVOICES = 20;

function invoiceResultStatus(invoice) {
  const checks = invoice.verificationResults || [];
  if (
    invoice.extractionStatus === 'FAILED' ||
    invoice.verificationStatus === 'VALIDATION_FAILED' ||
    checks.some((check) => check.status === 'FAIL')
  ) {
    return {
      label: 'Problem found',
      className: 'border-[#F3CCC9] bg-[#FCECEB] text-[#9E2118] dark:border-[#522A28] dark:bg-[#331B1A] dark:text-[#F09A93]',
    };
  }
  if (invoice.extractionStatus === 'COMPLETED' && invoice.verificationStatus === 'SAFE_TO_REVIEW') {
    return {
      label: 'Checks passed — clerk review',
      className: 'border-[#CBE5D5] bg-[#E9F5EE] text-[#17593A] dark:border-[#294A38] dark:bg-[#192E23] dark:text-[#7AD1A5]',
    };
  }
  return {
    label: 'Needs review',
    className: 'border-[#F0DDBB] bg-[#FFF6E5] text-[#8A5714] dark:border-[#5A4425] dark:bg-[#302819] dark:text-[#F0B96B]',
  };
}

export function UploadInvoicePage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const [routeNotice, setRouteNotice] = useState(location.state?.notice || '');
  const inputRef = useRef(null);
  const zipInputRef = useRef(null);
  const bulkPreviewUrls = useRef(new Set());

  const [mode, setMode] = useState(searchParams.get('mode') === 'bulk' ? 'bulk' : 'single');
  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [zipFile, setZipFile] = useState(null);
  const [bulkResults, setBulkResults] = useState([]);
  const [bulkSkipped, setBulkSkipped] = useState([]);
  const [bulkProcessed, setBulkProcessed] = useState(0);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [openBulkRow, setOpenBulkRow] = useState(null);
  const [dragOver, setDragOver] = useState(false);
  const [error, setError] = useState('');
  const [uploadedBy, setUploadedBy] = useState(getCurrentActorName);
  const [stage, setStage] = useState('idle'); // idle | uploading | processing | done | failed
  const [progress, setProgress] = useState(0);

  const clearBulkPreviewUrls = () => {
    bulkPreviewUrls.current.forEach((url) => URL.revokeObjectURL(url));
    bulkPreviewUrls.current.clear();
  };

  const clearBulkUpload = () => {
    clearBulkPreviewUrls();
    setZipFile(null);
    setBulkResults([]);
    setBulkSkipped([]);
    setBulkProcessed(0);
    setOpenBulkRow(null);
    if (zipInputRef.current) zipInputRef.current.value = '';
  };

  useEffect(() => () => clearBulkPreviewUrls(), []);

  const validateAndSelect = (selected) => {
    setError('');
    setStage('idle');
    setProgress(0);
    if (!selected) return;

    const lower = selected.name.toLowerCase();
    const extOk = ALLOWED_EXT.some((ext) => lower.endsWith(ext));
    if (!extOk && !ALLOWED_TYPES.includes(selected.type)) {
      setError('Unsupported file format. Please upload a PDF, PNG, JPG, or JPEG invoice.');
      return;
    }
    if (selected.size === 0) {
      setError('The selected file is empty.');
      return;
    }
    if (selected.size > MAX_BYTES) {
      setError('File exceeds the 15 MB size limit.');
      return;
    }

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(selected);
    setPreviewUrl(URL.createObjectURL(selected));
  };

  const clearFile = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(null);
    setPreviewUrl('');
    setError('');
    setStage('idle');
    setProgress(0);
    if (inputRef.current) inputRef.current.value = '';
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    const dropped = e.dataTransfer.files?.[0];
    if (mode === 'single') {
      validateAndSelect(dropped);
    } else {
      validateAndSelectZip(dropped);
    }
  };

  const validateAndSelectZip = (selected) => {
    setError('');
    if (!selected) return;
    if (!selected.name.toLowerCase().endsWith('.zip')) {
      setError('Choose a .zip archive containing PDF, PNG, JPG, or JPEG invoices.');
      return;
    }
    if (selected.size === 0) {
      setError('The selected ZIP file is empty.');
      return;
    }
    if (selected.size > MAX_ZIP_BYTES) {
      setError('ZIP file exceeds the 100 MB size limit.');
      return;
    }
    clearBulkPreviewUrls();
    setZipFile(selected);
    setBulkResults([]);
    setBulkSkipped([]);
    setBulkProcessed(0);
    setOpenBulkRow(null);
    if (zipInputRef.current) zipInputRef.current.value = '';
  };

  const handleBulkSubmit = async () => {
    if (!zipFile) {
      setError('Please select a ZIP file first.');
      return;
    }

    clearBulkPreviewUrls();
    setError('');
    setBulkResults([]);
    setBulkSkipped([]);
    setBulkProcessed(0);
    setOpenBulkRow(null);
    setBulkBusy(true);

    try {
      const archive = await JSZip.loadAsync(zipFile);
      const entries = Object.values(archive.files).filter((entry) => !entry.dir);
      const archiveFiles = entries.filter((entry) => {
        const baseName = entry.name.split('/').pop() || '';
        return baseName && !baseName.startsWith('.') && !entry.name.includes('__MACOSX/');
      });
      if (archiveFiles.length > MAX_ZIP_INVOICES) {
        throw new Error(`The ZIP contains ${archiveFiles.length} files. The limit is ${MAX_ZIP_INVOICES} files per batch.`);
      }
      const supportedEntries = [];
      const skipped = [];

      archiveFiles.forEach((entry) => {
        const baseName = entry.name.split('/').pop() || '';
        if (ALLOWED_EXT.some((ext) => baseName.toLowerCase().endsWith(ext))) {
          supportedEntries.push(entry);
        } else {
          skipped.push(entry.name);
        }
      });

      if (supportedEntries.length === 0) {
        throw new Error('No PDF, PNG, JPG, or JPEG invoices were found in this ZIP file.');
      }
      if (supportedEntries.length > MAX_ZIP_INVOICES) {
        throw new Error(`The ZIP contains ${supportedEntries.length} supported files. The limit is ${MAX_ZIP_INVOICES} invoices per batch.`);
      }

      setBulkSkipped(skipped);
      setBulkResults(supportedEntries.map((entry, index) => ({
        key: `${index}-${entry.name}`,
        fileName: entry.name,
        status: 'queued',
        invoice: null,
        error: '',
        previewUrl: '',
      })));

      const actor = setCurrentActorName(uploadedBy);
      setUploadedBy(actor);
      for (let index = 0; index < supportedEntries.length; index += 1) {
        const entry = supportedEntries[index];
        const key = `${index}-${entry.name}`;
        let invoiceBlob = null;
        setBulkResults((current) => current.map((result) =>
          result.key === key ? { ...result, status: 'processing' } : result
        ));
        try {
          const uncompressedSize = entry._data?.uncompressedSize;
          if (Number.isFinite(uncompressedSize) && uncompressedSize > MAX_BYTES) {
            throw new Error(`File exceeds the ${formatFileSize(MAX_BYTES)} per-invoice size limit.`);
          }
          invoiceBlob = await entry.async('blob');
          if (invoiceBlob.size === 0) throw new Error('File is empty.');
          if (invoiceBlob.size > MAX_BYTES) {
            throw new Error(`File exceeds the ${formatFileSize(MAX_BYTES)} per-invoice size limit.`);
          }

          const fileName = entry.name.split('/').pop();
          const extension = fileName.toLowerCase().slice(fileName.lastIndexOf('.'));
          const mimeType = extension === '.pdf'
            ? 'application/pdf'
            : extension === '.png'
              ? 'image/png'
              : 'image/jpeg';
          const invoiceFile = new File([invoiceBlob], fileName, { type: mimeType });
          const invoice = await invoiceApi.upload(invoiceFile, actor, true);
          setBulkResults((current) => current.map((result) =>
            result.key === key ? { ...result, status: 'complete', invoice } : result
          ));
        } catch (err) {
          const message = extractErrorMessage(err, 'Could not process this invoice.');
          const blobUrl = invoiceBlob && invoiceBlob.size <= MAX_BYTES
            ? URL.createObjectURL(invoiceBlob)
            : '';
          if (blobUrl) bulkPreviewUrls.current.add(blobUrl);
          setBulkResults((current) => current.map((result) =>
            result.key === key ? { ...result, status: 'failed', error: message, previewUrl: blobUrl } : result
          ));
        } finally {
          setBulkProcessed((count) => count + 1);
        }
      }
    } catch (err) {
      setError(err.message || 'The ZIP could not be read. Check the archive and try again.');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (mode === 'bulk') {
      await handleBulkSubmit();
      return;
    }
    if (!file) {
      setError('Please select an invoice file first.');
      return;
    }
    setError('');
    setStage('uploading');
    setProgress(0);

    try {
      const actor = setCurrentActorName(uploadedBy);
      setUploadedBy(actor);
      const result = await invoiceApi.upload(file, actor, true, (pct) => {
        setProgress(pct);
        if (pct >= 100) setStage('processing');
      });
      setStage('done');
      navigate(`/invoices/${result.id}`);
    } catch (err) {
      setStage('failed');
      setError(extractErrorMessage(err));
    }
  };

  const isBusy = stage === 'uploading' || stage === 'processing' || bulkBusy;

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {routeNotice && (
        <div className="rounded-md border border-[#CBE5D5] dark:border-[#294A38] bg-[#E9F5EE] dark:bg-[#192E23] p-3 flex items-center justify-between gap-2 text-sm text-[#17593A] dark:text-[#7AD1A5]">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {routeNotice}
          </span>
          <button
            type="button"
            onClick={() => setRouteNotice('')}
            className="p-0.5 hover:opacity-75"
            aria-label="Dismiss notice"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      <div>
        <h2 className="text-lg font-semibold tracking-tight text-[#171717] dark:text-[#EAEAEA]">
          Invoice Upload
        </h2>
        <p className="text-sm text-[#525252] dark:text-[#A1A1AA]">
          Upload one invoice or process up to 20 PDF and image invoices from a ZIP archive. Each invoice is extracted and checked separately.
        </p>
      </div>

      <div className="flex gap-2" role="tablist" aria-label="Upload type">
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'single'}
          onClick={() => setMode('single')}
          disabled={isBusy}
          className={mode === 'single' ? 'ig-btn-primary' : 'ig-btn-secondary'}
        >
          <FileText className="w-3.5 h-3.5" />
          Single invoice
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'bulk'}
          onClick={() => setMode('bulk')}
          disabled={isBusy}
          className={mode === 'bulk' ? 'ig-btn-primary' : 'ig-btn-secondary'}
        >
          <FileArchive className="w-3.5 h-3.5" />
          Bulk ZIP (up to 20)
        </button>
      </div>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-5 gap-5">
        <div className="lg:col-span-3 space-y-4">
          {mode === 'single' ? (
            <>
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
            onClick={() => !isBusy && inputRef.current?.click()}
            className={`ig-card p-8 border-dashed text-center cursor-pointer transition-colors ${
              dragOver
                ? 'border-[#1F6F4A] bg-[#F2F7F4] dark:bg-[#19261F]'
                : 'hover:border-[#A3A3A0] dark:hover:border-[#525252]'
            }`}
          >
            <input
              ref={inputRef}
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
              className="hidden"
              onChange={(e) => validateAndSelect(e.target.files?.[0])}
              disabled={isBusy}
            />
            <div className="w-11 h-11 mx-auto rounded-md bg-[#F2F2EE] dark:bg-[#252525] border border-[#E5E5E0] dark:border-[#333333] flex items-center justify-center text-[#525252] dark:text-[#A1A1AA]">
              <UploadCloud className="w-5 h-5" />
            </div>
            <p className="mt-3 text-sm font-medium text-[#171717] dark:text-[#EAEAEA]">
              Drop your invoice here, or <span className="text-[#1F6F4A] dark:text-[#7AD1A5]">browse</span>
            </p>
            <p className="mt-1 text-xs text-[#737373] dark:text-[#A1A1AA]">
              Supports PDF, PNG, JPG, JPEG up to 15 MB
            </p>
          </div>

          {file && (
            <div className="ig-card p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-md bg-[#F2F2EE] dark:bg-[#252525] flex items-center justify-center shrink-0">
                  <FileText className="w-4 h-4 text-[#525252] dark:text-[#A1A1AA]" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-medium truncate text-[#171717] dark:text-[#EAEAEA]">
                    {file.name}
                  </div>
                  <div className="text-xs text-[#737373] dark:text-[#A1A1AA]">
                    {formatFileSize(file.size)} · {file.type || 'document'}
                  </div>
                </div>
              </div>
              {!isBusy && (
                <button
                  type="button"
                  onClick={clearFile}
                  className="p-1.5 rounded hover:bg-[#F2F2EE] dark:hover:bg-[#2A2A2A] text-[#525252] dark:text-[#A1A1AA]"
                  aria-label="Remove file"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          )}
            </>
          ) : (
            <div className="space-y-4">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={handleDrop}
                onClick={() => !isBusy && zipInputRef.current?.click()}
                className={`ig-card p-8 border-dashed text-center cursor-pointer transition-colors ${
                  dragOver
                    ? 'border-[#1F6F4A] bg-[#F2F7F4] dark:bg-[#19261F]'
                    : 'hover:border-[#A3A3A0] dark:hover:border-[#525252]'
                }`}
              >
                <input
                  ref={zipInputRef}
                  type="file"
                  accept=".zip,application/zip"
                  className="hidden"
                  onChange={(e) => validateAndSelectZip(e.target.files?.[0])}
                  disabled={isBusy}
                />
                <div className="w-11 h-11 mx-auto rounded-md bg-[#F2F2EE] dark:bg-[#252525] border border-[#E5E5E0] dark:border-[#333333] flex items-center justify-center text-[#525252] dark:text-[#A1A1AA]">
                  <FileArchive className="w-5 h-5" />
                </div>
                <p className="mt-3 text-sm font-medium text-[#171717] dark:text-[#EAEAEA]">
                  Drop a ZIP archive here, or <span className="text-[#1F6F4A] dark:text-[#7AD1A5]">browse</span>
                </p>
                <p className="mt-1 text-xs text-[#737373] dark:text-[#A1A1AA]">
                  Up to 20 PDF, PNG, JPG, or JPEG invoices · 100 MB archive · 15 MB per invoice
                </p>
              </div>

              {zipFile && (
                <div className="ig-card p-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <FileArchive className="w-5 h-5 shrink-0 text-[#525252] dark:text-[#A1A1AA]" />
                    <div className="min-w-0">
                      <div className="text-sm font-medium truncate">{zipFile.name}</div>
                      <div className="text-xs text-[#737373] dark:text-[#A1A1AA]">{formatFileSize(zipFile.size)}</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={clearBulkUpload}
                    className="p-1.5 rounded hover:bg-[#F2F2EE] dark:hover:bg-[#2A2A2A] text-[#525252] dark:text-[#A1A1AA]"
                    aria-label="Remove ZIP file"
                    disabled={isBusy}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {bulkResults.length > 0 && (
                <section aria-label="Bulk invoice results" className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold">Invoice results</h3>
                    <span className="text-xs text-[#737373] dark:text-[#A1A1AA]">
                      {bulkProcessed} of {bulkResults.length} processed
                    </span>
                  </div>
                  {bulkResults.map((result, index) => {
                    const invoice = result.invoice;
                    const verdict = invoice ? invoiceResultStatus(invoice) : null;
                    const expanded = openBulkRow === index;
                    const isPdf = result.fileName.toLowerCase().endsWith('.pdf');
                    const previewSrc = invoice ? invoiceApi.fileUrl(invoice.id) : result.previewUrl;
                    const rowClass = result.status === 'failed'
                      ? 'border-[#F3CCC9] bg-[#FCECEB] dark:border-[#522A28] dark:bg-[#331B1A]'
                      : verdict?.label.startsWith('Checks passed')
                        ? 'border-[#CBE5D5] bg-[#E9F5EE] dark:border-[#294A38] dark:bg-[#192E23]'
                        : verdict
                          ? 'border-[#F0DDBB] bg-[#FFF6E5] dark:border-[#5A4425] dark:bg-[#302819]'
                          : 'border-[#E5E5E0] bg-white dark:border-[#333333] dark:bg-[#1B1B1B]';
                    return (
                      <div key={result.key} className={`rounded-md border overflow-hidden ${rowClass}`}>
                        <button
                          type="button"
                          aria-expanded={expanded}
                          onClick={() => setOpenBulkRow(expanded ? null : index)}
                          className="w-full p-3 flex items-center justify-between gap-3 text-left"
                        >
                          <span className="min-w-0">
                            <span className="block text-sm font-medium truncate">{result.fileName}</span>
                            <span className="block mt-0.5 text-xs text-[#525252] dark:text-[#A1A1AA]">
                              {result.status === 'failed'
                                ? 'Upload failed'
                                : verdict?.label || (result.status === 'processing' ? 'Processing…' : 'Waiting')}
                              {invoice?.vendorName ? ` · ${invoice.vendorName}` : ''}
                              {invoice?.invoiceNumber ? ` · #${invoice.invoiceNumber}` : ''}
                            </span>
                          </span>
                          <span className="flex items-center gap-2 shrink-0">
                            {result.status === 'failed' ? (
                              <AlertCircle className="w-4 h-4 text-[#9E2118]" />
                            ) : verdict?.label.startsWith('Checks passed') ? (
                              <CheckCircle2 className="w-4 h-4 text-[#17593A]" />
                            ) : result.status === 'processing' ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : null}
                            {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                          </span>
                        </button>

                        {expanded && (
                          <div className="border-t border-[#E5E5E0] dark:border-[#333333] bg-white dark:bg-[#1B1B1B] p-4 space-y-4">
                            {result.error && (
                              <p className="text-sm text-[#9E2118] dark:text-[#F09A93]">{result.error}</p>
                            )}
                            {invoice && (
                              <>
                                <div className="grid grid-cols-2 gap-3 text-xs">
                                  {[
                                    ['Vendor', invoice.vendorName],
                                    ['Invoice number', invoice.invoiceNumber],
                                    ['Invoice date', formatDate(invoice.invoiceDate)],
                                    ['Due date', formatDate(invoice.dueDate)],
                                    ['Purchase order', invoice.purchaseOrderNumber],
                                    ['Currency', invoice.currency],
                                    ['Subtotal', formatCurrency(invoice.subtotal, invoice.currency)],
                                    ['Discount', formatCurrency(invoice.discount, invoice.currency)],
                                    ['Tax', formatCurrency(invoice.taxAmount, invoice.currency)],
                                    ['Total', formatCurrency(invoice.totalAmount, invoice.currency)],
                                    ['Amount due', formatCurrency(invoice.amountDue, invoice.currency)],
                                    ['Extraction', humanizeStatus(invoice.extractionStatus)],
                                    ['Approval', humanizeStatus(invoice.approvalStatus)],
                                    ['Extraction method', invoice.extractionMode],
                                    ['Confidence', invoice.extractionConfidence],
                                    ['Uploaded by', invoice.uploadedBy],
                                    ['Uploaded at', formatDateTime(invoice.createdAt)],
                                    ['File size', formatFileSize(invoice.fileSize)],
                                  ].map(([label, value]) => (
                                    <div key={label}>
                                      <div className="text-[#737373] dark:text-[#A1A1AA]">{label}</div>
                                      <div className="font-medium break-words">{value || '—'}</div>
                                    </div>
                                  ))}
                                </div>
                                {(invoice.vendorAddress || invoice.vendorEmail || invoice.vendorPhone || invoice.taxRegistrationNumber) && (
                                  <div className="text-xs space-y-1">
                                    <h4 className="font-semibold">Vendor details</h4>
                                    {invoice.vendorAddress && <p>{invoice.vendorAddress}</p>}
                                    {invoice.vendorEmail && <p>{invoice.vendorEmail}</p>}
                                    {invoice.vendorPhone && <p>{invoice.vendorPhone}</p>}
                                    {invoice.taxRegistrationNumber && <p>Tax ID: {invoice.taxRegistrationNumber}</p>}
                                  </div>
                                )}
                                {(invoice.items || []).length > 0 && (
                                  <div className="overflow-x-auto">
                                    <h4 className="mb-2 text-xs font-semibold">Line items</h4>
                                    <table className="w-full text-xs text-left">
                                      <thead>
                                        <tr className="border-b border-[#E5E5E0] dark:border-[#333333]">
                                          <th className="py-1 pr-2">Description</th>
                                          <th className="py-1 px-2">Qty</th>
                                          <th className="py-1 px-2">Unit price</th>
                                          <th className="py-1 px-2">Tax rate</th>
                                          <th className="py-1 px-2">Tax</th>
                                          <th className="py-1 pl-2 text-right">Total</th>
                                        </tr>
                                      </thead>
                                      <tbody>
                                        {invoice.items.map((item, itemIndex) => (
                                          <tr key={item.id || itemIndex} className="border-b border-[#EFEFEA] dark:border-[#2A2A2A]">
                                            <td className="py-1 pr-2">{item.description || '—'}</td>
                                            <td className="py-1 px-2">{item.quantity ?? '—'}</td>
                                            <td className="py-1 px-2">{formatCurrency(item.unitPrice, invoice.currency)}</td>
                                            <td className="py-1 px-2">{item.taxRate ?? '—'}</td>
                                            <td className="py-1 px-2">{formatCurrency(item.taxAmount, invoice.currency)}</td>
                                            <td className="py-1 pl-2 text-right">{formatCurrency(item.totalAmount, invoice.currency)}</td>
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </div>
                                )}
                                <div className="space-y-2 text-xs">
                                  <h4 className="font-semibold">Automated checks</h4>
                                  <p>Overall: {humanizeStatus(invoice.verificationStatus)} — approval remains a clerk decision.</p>
                                  {(invoice.verificationResults || []).map((check, checkIndex) => (
                                    <div key={check.id || checkIndex} className="flex items-start gap-2">
                                      <span className={check.status === 'PASS' ? 'text-[#17593A]' : check.status === 'FAIL' ? 'text-[#9E2118]' : 'text-[#8A5714]'}>
                                        {humanizeStatus(check.status)}
                                      </span>
                                      <span>{check.message}</span>
                                    </div>
                                  ))}
                                </div>
                                {((invoice.extractionWarnings || []).length > 0 || (invoice.missingFields || []).length > 0) && (
                                  <div className="text-xs space-y-1">
                                    <h4 className="font-semibold">Extraction warnings and missing fields</h4>
                                    {(invoice.extractionWarnings || []).map((warning, warningIndex) => <p key={warningIndex}>{warning}</p>)}
                                    {(invoice.missingFields || []).map((field) => <p key={field}>Missing: {humanizeStatus(field)}</p>)}
                                  </div>
                                )}
                                {invoice.rawExtractedText && (
                                  <details className="text-xs">
                                    <summary className="cursor-pointer font-semibold">Raw extracted text</summary>
                                    <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded bg-[#F7F7F5] dark:bg-[#141414] p-3">
                                      {invoice.rawExtractedText}
                                    </pre>
                                  </details>
                                )}
                                <button
                                  type="button"
                                  className="ig-btn-secondary text-xs"
                                  onClick={() => navigate(`/invoices/${invoice.id}`)}
                                >
                                  Open full invoice review
                                </button>
                              </>
                            )}
                            {isPdf && previewSrc ? (
                              <iframe
                                src={previewSrc}
                                title={`Preview ${result.fileName}`}
                                className="w-full h-[420px] rounded border border-[#E5E5E0] dark:border-[#333333] bg-white"
                              />
                            ) : previewSrc ? (
                              <img
                                src={previewSrc}
                                alt={`Preview ${result.fileName}`}
                                className="max-h-[420px] max-w-full mx-auto object-contain rounded border border-[#E5E5E0] dark:border-[#333333]"
                              />
                            ) : null}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </section>
              )}
            </div>
          )}

          {error && (
            <div className="rounded-md border border-[#F3CCC9] dark:border-[#522A28] bg-[#FCECEB] dark:bg-[#331B1A] p-3 flex items-start gap-2.5 text-sm text-[#9E2118] dark:text-[#F09A93]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {isBusy && (mode === 'bulk' ? (
            <div className="ig-card p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs font-medium">
                <span className="flex items-center gap-2 text-[#171717] dark:text-[#EAEAEA]">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Processing invoices one at a time...
                </span>
                <span className="tabular-nums text-[#525252] dark:text-[#A1A1AA]">
                  {bulkProcessed}/{bulkResults.length}
                </span>
              </div>
              <div className="h-1.5 w-full rounded bg-[#EFEFEA] dark:bg-[#2A2A2A] overflow-hidden">
                <div
                  className="h-full bg-[#1F6F4A] dark:bg-[#3D9970] transition-all"
                  style={{ width: `${bulkResults.length ? (bulkProcessed / bulkResults.length) * 100 : 0}%` }}
                />
              </div>
            </div>
          ) : (
            <div className="ig-card p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs font-medium">
                <span className="flex items-center gap-2 text-[#171717] dark:text-[#EAEAEA]">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  {stage === 'uploading'
                    ? 'Uploading invoice to server...'
                    : 'Extracting text, parsing fields, and running verification checks...'}
                </span>
                <span className="tabular-nums text-[#525252] dark:text-[#A1A1AA]">{progress}%</span>
              </div>
              <div className="h-1.5 w-full rounded bg-[#EFEFEA] dark:bg-[#2A2A2A] overflow-hidden">
                <div
                  className="h-full bg-[#1F6F4A] dark:bg-[#3D9970] transition-all"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          ))}

          {mode === 'single' && stage === 'done' && (
            <div className="rounded-md border border-[#CBE5D5] dark:border-[#294A38] bg-[#E9F5EE] dark:bg-[#192E23] p-3 flex items-center gap-2 text-sm text-[#17593A] dark:text-[#7AD1A5]">
              <CheckCircle2 className="w-4 h-4" />
              <span>Upload complete. Opening invoice review...</span>
            </div>
          )}

          <div className="ig-card p-4 space-y-3">
            <div>
              <label className="ig-label" htmlFor="uploadedBy">
                Uploaded by
              </label>
              <input
                id="uploadedBy"
                type="text"
                value={uploadedBy}
                onChange={(e) => {
                  setUploadedBy(e.target.value);
                  setCurrentActorName(e.target.value);
                }}
                className="ig-input"
                placeholder="Accounts Clerk"
                disabled={isBusy}
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={mode === 'single' ? clearFile : clearBulkUpload}
                className="ig-btn-secondary"
                disabled={!(mode === 'single' ? file : zipFile) || isBusy}
              >
                Clear
              </button>
              <button type="submit" className="ig-btn-primary" disabled={!(mode === 'single' ? file : zipFile) || isBusy}>
                {isBusy ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Processing...
                  </>
                ) : (
                  mode === 'single' ? 'Upload & Verify' : 'Analyze ZIP invoices'
                )}
              </button>
            </div>
          </div>
        </div>

        {mode === 'single' && <div className="lg:col-span-2 ig-card overflow-hidden flex flex-col min-h-[360px]">
          <div className="px-4 py-3 border-b border-[#E5E5E0] dark:border-[#333333] text-xs font-medium text-[#525252] dark:text-[#A1A1AA]">
            Document Preview
          </div>
          <div className="flex-1 bg-[#F7F7F5] dark:bg-[#141414] flex items-center justify-center p-3">
            {!previewUrl ? (
              <p className="text-xs text-[#737373] dark:text-[#A1A1AA] text-center">
                Select a PDF or image invoice to preview it before uploading.
              </p>
            ) : file?.type === 'application/pdf' ? (
              <iframe
                src={previewUrl}
                title="Invoice PDF preview"
                className="w-full h-[380px] rounded border border-[#E5E5E0] dark:border-[#333333] bg-white"
              />
            ) : (
              <img
                src={previewUrl}
                alt="Invoice preview"
                className="max-h-[380px] w-auto object-contain rounded border border-[#E5E5E0] dark:border-[#333333]"
              />
            )}
          </div>
        </div>}
      </form>
    </div>
  );
}
