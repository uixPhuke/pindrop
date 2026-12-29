export default function HomePage() {
  return (
    <section className="grid gap-8">
      <div className="grid gap-3">
        <p className="text-sm font-semibold uppercase tracking-[.16em] text-accent">Workspace</p>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Projects</h1>
        <p className="max-w-2xl text-base leading-7 text-muted">
          The project dashboard is being built. Project setup, review links, and feedback triage will appear here as the next milestones are completed.
        </p>
      </div>
      <div className="rounded-lg border border-line bg-surface p-6 sm:p-8">
        <h2 className="text-lg font-semibold">Review workspace</h2>
        <p className="mt-2 max-w-xl leading-7 text-muted">
          PinDrop is self-hosted visual feedback for staging websites. Clients will review pages from a link, and their pinned comments will be managed in this dashboard.
        </p>
      </div>
    </section>
  );
}
