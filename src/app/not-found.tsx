import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-xl px-4 py-24 text-center">
      <h1 className="text-xl font-semibold">Page not found</h1>
      <p className="mt-2 text-sm text-navy-500">It may have been removed or is not available to you.</p>
      <Link href="/" className="mt-6 inline-block text-accent">Back to home</Link>
    </div>
  );
}
