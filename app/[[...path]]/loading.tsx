export default function Loading() {
  return (
    <main
      aria-label="Loading Watch Zone"
      aria-busy="true"
      className="shell page"
    >
      <div className="skeleton-heading" />
      <div className="product-grid">
        {[0, 1, 2, 3].map((v) => (
          <div key={v} className="skeleton-card" />
        ))}
      </div>
    </main>
  );
}
