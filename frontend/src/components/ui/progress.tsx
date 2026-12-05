export function ProgressBar({ value, threshold }: { value: number; threshold?: number[] }) {
  return (
    <div className="relative h-2 w-full overflow-hidden rounded-full bg-line">
      <div className="h-full bg-brand transition-all" style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
      {threshold?.map((t) => <span key={t} className="absolute top-0 h-full w-0.5 bg-ink/40" style={{ left: `${t}%` }} />)}
    </div>
  );
}

/** Square progress dial in brand colours. */
export function CompletionDial({ value, size = 112 }: { value: number; size?: number }) {
  const r = 44;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" className="size-full -rotate-90">
        <circle cx="50" cy="50" r={r} fill="none" stroke="var(--color-line)" strokeWidth="9" />
        <circle cx="50" cy="50" r={r} fill="none" stroke="var(--color-brand)" strokeWidth="9" strokeDasharray={c} strokeDashoffset={c * (1 - value / 100)} />
      </svg>
      <div className="absolute inset-0 grid place-items-center">
        <span className="text-2xl font-bold text-ink tabular-nums">
          {value}
          <span className="text-sm font-medium text-muted">%</span>
        </span>
      </div>
    </div>
  );
}
