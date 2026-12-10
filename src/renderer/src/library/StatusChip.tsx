import type { DataStatus } from '../../../core';

export const STATUS_LABEL: Record<DataStatus, string> = {
  imported: 'Imported',
  verified: 'Verified',
  'user-created': 'User-created',
  inferred: 'Inferred',
  unverified: 'Unverified',
};

export function StatusChip({ status }: { status: DataStatus }) {
  return <span className={`chip ${status}`}>{STATUS_LABEL[status]}</span>;
}
