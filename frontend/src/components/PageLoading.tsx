export function PageLoading({ label, variant = "cards", rows = 4 }: { label: string; variant?: "cards" | "table" | "detail"; rows?: number }) {
  return <div className={`page-loading page-loading-${variant}`} role="status" aria-live="polite" aria-label={label}>
    <span className="sr-only">{label}</span>
    {variant === "cards" && Array.from({ length: rows }, (_, index) => <div className="loading-skeleton loading-skeleton-card" key={index}><i /><b /><em /><em /></div>)}
    {variant === "table" && <div className="loading-skeleton loading-skeleton-table">{Array.from({ length: rows }, (_, index) => <i key={index} />)}</div>}
    {variant === "detail" && <><div className="loading-skeleton loading-skeleton-heading"><i /><b /><em /></div><div className="loading-skeleton loading-skeleton-detail">{Array.from({ length: rows }, (_, index) => <i key={index} />)}</div></>}
  </div>;
}
