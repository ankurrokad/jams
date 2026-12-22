"use client";

export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="message">
      <h1>Off air</h1>
      <p>Something broke while playing.</p>
      <button onClick={reset}>Try again</button>
    </main>
  );
}
