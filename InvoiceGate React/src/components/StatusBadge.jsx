import React from 'react';
import { humanizeStatus } from '../utils/format';

const STYLES = {
  // Approval
  APPROVED: 'bg-[#E9F5EE] text-[#17593A] border-[#CBE5D5] dark:bg-[#192E23] dark:text-[#7AD1A5] dark:border-[#294A38]',
  REJECTED: 'bg-[#FCECEB] text-[#9E2118] border-[#F3CCC9] dark:bg-[#331B1A] dark:text-[#F09A93] dark:border-[#522A28]',
  PENDING: 'bg-[#F2F2EE] text-[#525252] border-[#E0E0DA] dark:bg-[#252525] dark:text-[#D4D4D8] dark:border-[#3A3A3A]',
  NEEDS_REVIEW: 'bg-[#FEF4E4] text-[#9A5B13] border-[#F3DCBA] dark:bg-[#332717] dark:text-[#F0B96B] dark:border-[#4F3B20]',

  // Verification
  SAFE_TO_REVIEW: 'bg-[#E9F5EE] text-[#17593A] border-[#CBE5D5] dark:bg-[#192E23] dark:text-[#7AD1A5] dark:border-[#294A38]',
  POTENTIAL_DUPLICATE: 'bg-[#FCECEB] text-[#9E2118] border-[#F3CCC9] dark:bg-[#331B1A] dark:text-[#F09A93] dark:border-[#522A28]',
  VALIDATION_FAILED: 'bg-[#FCECEB] text-[#9E2118] border-[#F3CCC9] dark:bg-[#331B1A] dark:text-[#F09A93] dark:border-[#522A28]',
  NOT_VERIFIED: 'bg-[#F2F2EE] text-[#525252] border-[#E0E0DA] dark:bg-[#252525] dark:text-[#A1A1AA] dark:border-[#3A3A3A]',

  // Extraction
  COMPLETED: 'bg-[#E9F5EE] text-[#17593A] border-[#CBE5D5] dark:bg-[#192E23] dark:text-[#7AD1A5] dark:border-[#294A38]',
  PARTIAL: 'bg-[#FEF4E4] text-[#9A5B13] border-[#F3DCBA] dark:bg-[#332717] dark:text-[#F0B96B] dark:border-[#4F3B20]',
  EXTRACTING: 'bg-[#F2F2EE] text-[#3F3F46] border-[#D4D4D0] dark:bg-[#252525] dark:text-[#D4D4D8] dark:border-[#3A3A3A]',
  FAILED: 'bg-[#FCECEB] text-[#9E2118] border-[#F3CCC9] dark:bg-[#331B1A] dark:text-[#F09A93] dark:border-[#522A28]',

  // Checks & duplicate resolution
  PASS: 'bg-[#E9F5EE] text-[#17593A] border-[#CBE5D5] dark:bg-[#192E23] dark:text-[#7AD1A5] dark:border-[#294A38]',
  WARNING: 'bg-[#FEF4E4] text-[#9A5B13] border-[#F3DCBA] dark:bg-[#332717] dark:text-[#F0B96B] dark:border-[#4F3B20]',
  FAIL: 'bg-[#FCECEB] text-[#9E2118] border-[#F3CCC9] dark:bg-[#331B1A] dark:text-[#F09A93] dark:border-[#522A28]',
  SKIPPED: 'bg-[#F2F2EE] text-[#525252] border-[#E0E0DA] dark:bg-[#252525] dark:text-[#A1A1AA] dark:border-[#3A3A3A]',
  OPEN: 'bg-[#FEF4E4] text-[#9A5B13] border-[#F3DCBA] dark:bg-[#332717] dark:text-[#F0B96B] dark:border-[#4F3B20]',
  CONFIRMED_DUPLICATE: 'bg-[#FCECEB] text-[#9E2118] border-[#F3CCC9] dark:bg-[#331B1A] dark:text-[#F09A93] dark:border-[#522A28]',
  NOT_DUPLICATE: 'bg-[#E9F5EE] text-[#17593A] border-[#CBE5D5] dark:bg-[#192E23] dark:text-[#7AD1A5] dark:border-[#294A38]',
};

const LABELS = {
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  PENDING: 'Waiting',
  NEEDS_REVIEW: 'Needs a Look',
  SAFE_TO_REVIEW: 'Ready to Approve',
  POTENTIAL_DUPLICATE: 'Possible Duplicate',
  VALIDATION_FAILED: 'Check Failed',
  NOT_VERIFIED: 'Not Checked',
  COMPLETED: 'Read OK',
  PARTIAL: 'Partially Read',
  EXTRACTING: 'Reading...',
  FAILED: 'Could Not Read',
  PASS: 'Passed',
  WARNING: 'Warning',
  FAIL: 'Failed',
  SKIPPED: 'Skipped',
  OPEN: 'Needs Decision',
  CONFIRMED_DUPLICATE: 'Duplicate',
  NOT_DUPLICATE: 'Not Duplicate',
};

export function StatusBadge({ status, label }) {
  const cls = STYLES[status] || STYLES.PENDING;
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium border whitespace-nowrap ${cls}`}
    >
      {label || LABELS[status] || humanizeStatus(status)}
    </span>
  );
}
