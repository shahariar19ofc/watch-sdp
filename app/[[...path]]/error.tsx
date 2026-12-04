"use client";
export default function PageError({ reset }: { reset: () => void }) {
  return (
    <main className="reading">
      <p className="eyebrow">WATCH ZONE</p>
      <h1>Unable to load this page</h1>
      <p>
        Please try again. Your order history is saved in the store database.
      </p>
      <button className="button" onClick={reset}>
        Try again
      </button>
    </main>
  );
}
