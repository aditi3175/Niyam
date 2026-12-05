import Link from 'next/link';

export default function NotFound() {
  return (
    <main id="main" className="reading quiet">
      <h1>Not found.</h1>
      <p>There is no page at this address. <Link href="/">Go home →</Link></p>
    </main>
  );
}
