import Link from "next/link";

export const metadata = { title: "Checkout canceled" };
export default function CancelPage() {
  return (
    <div className="mx-auto max-w-lg px-4 py-20 text-center">
      <h1 className="text-2xl font-semibold">Checkout canceled</h1>
      <p className="mt-3 text-sm text-navy-500">You were not charged.</p>
      <Link className="mt-6 inline-block text-accent" href="/">Back to browsing</Link>
    </div>
  );
}
