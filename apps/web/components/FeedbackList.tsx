import type { PinSummary } from '@pindrop/shared';
import { StatusBadge } from './StatusBadge';

export function FeedbackCard({ pin }: { pin: PinSummary }) {
  const path = new URL(pin.pageUrl).pathname;
  return <article className="min-w-0 rounded-lg border border-line bg-surface p-4 sm:p-5">
    <div className="flex flex-wrap items-center justify-between gap-2"><StatusBadge status={pin.status} /><span className="text-xs text-muted">{pin.createdAt.slice(0, 10)}</span></div>
    <p className="mt-3 break-words font-medium whitespace-pre-wrap">{pin.firstReplyPreview || 'Feedback'}</p>
    <p className="mt-3 break-all font-mono text-xs text-muted">{path}</p>
    <dl className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted"><div className="flex gap-1"><dt>From</dt><dd>{pin.createdBy.displayName}</dd></div><div className="flex gap-1"><dt>Device</dt><dd>{pin.context.device}</dd></div><div className="flex gap-1"><dt>Replies</dt><dd>{pin.replyCount}</dd></div></dl>
  </article>;
}

export function FeedbackList({ pins }: { pins: PinSummary[] }) {
  return <ul className="grid gap-3" aria-label="Feedback list">{pins.map((pin) => <li key={pin.id}><FeedbackCard pin={pin} /></li>)}</ul>;
}
