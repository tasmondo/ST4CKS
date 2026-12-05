export function EmptyState({ title, body, children }: { title: string; body?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="bench mx-auto my-10 max-w-xl rounded-xl p-8 text-center">
      <h1 className="text-xl font-semibold text-sleeve">{title}</h1>
      {body && <p className="mt-2 text-ink-muted">{body}</p>}
      {children && <div className="mt-4 flex justify-center gap-2">{children}</div>}
    </div>
  );
}
