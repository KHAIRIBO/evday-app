import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="login">
      <h1>Not found</h1>
      <p>This page or account doesn’t exist. It may have been deleted.</p>
      <Link className="btn" href="/admin">
        Back to the dashboard
      </Link>
    </main>
  );
}
