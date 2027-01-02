import type { PinSummary, PinStatus } from '@pindrop/shared';
import { FeedbackCard } from './FeedbackList';

const columns: Array<{ status: PinStatus; title: string }> = [
  { status: 'open', title: 'Open' }, { status: 'in_progress', title: 'In Progress' }, { status: 'resolved', title: 'Resolved' },
];

export function FeedbackBoard({ pins, onSelect }: { pins: PinSummary[]; onSelect?: (pinId: string) => void }) {
  return <div className="grid gap-4 lg:grid-cols-3" aria-label="Feedback board">{columns.map(({ status, title }) => {
    const items = pins.filter((pin) => pin.status === status);
    return <section className="min-w-0 rounded-lg border border-line bg-canvas p-3" key={status} aria-label={`${title} column`}><h2 className="mb-3 flex items-center justify-between font-semibold"><span>{title}</span><span className="rounded-full border border-line bg-surface px-2 text-sm">{items.length}</span></h2>{items.length ? <ul className="grid gap-3">{items.map((pin) => <li key={pin.id}><FeedbackCard pin={pin} onSelect={onSelect} /></li>)}</ul> : <p className="text-sm text-muted">No loaded feedback</p>}</section>;
  })}</div>;
}
