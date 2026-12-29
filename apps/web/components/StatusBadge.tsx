import type { PinStatus } from '@pindrop/shared';

const labels: Record<PinStatus, string> = { open: 'Open', in_progress: 'In Progress', resolved: 'Resolved' };

export function StatusBadge({ status }: { status: PinStatus }) {
  return <span className={`pd-status pd-status-${status.replace('_', '-')}`}>{labels[status]}</span>;
}
