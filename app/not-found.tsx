import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <main className="message">
      <h1>404</h1>
      <p>Nothing is playing on this frequency.</p>
      <Link href="/">Back to the radio</Link>
    </main>
  );
}
