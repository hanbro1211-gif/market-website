import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { buttonVariants } from "@/components/ui/button";
import { signOut } from "@/app/actions";
import { cn } from "@/lib/utils";
import { isConfigured } from "@/lib/marketplace/queries";
import { SearchBar } from "@/components/marketplace/search-bar";

export const BRAND = "Mediaflicker"; // mediaflicker.com

export async function SiteHeader() {
  let email: string | null = null;
  if (isConfigured()) {
    try {
      const supabase = await createClient();
      email = (await supabase.auth.getUser()).data.user?.email ?? null;
    } catch (err) {
      unstable_rethrow(err);
      email = null; // never let an auth lookup take the whole layout down
    }
  }
  return (
    <header className="border-b border-line bg-white">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4 sm:px-6">
        <Link href="/" className="shrink-0 text-lg font-semibold tracking-tight text-navy-950">{BRAND}</Link>
        <div className="hidden max-w-xl flex-1 md:block"><SearchBar /></div>
        <nav aria-label="Primary" className="ml-auto hidden gap-5 text-sm text-navy-700 lg:flex">
          <Link href="/#categories" className="hover:text-navy-950">Categories</Link>
          <Link href="/pricing" className="hover:text-navy-950">Pricing</Link>
          <Link href="/signup?contributor=1" className="hover:text-navy-950">Sell your work</Link>
        </nav>
        <div className="ml-auto flex items-center gap-2 lg:ml-0">
          <Link href="/search" className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "md:hidden")}>Search</Link>
          {email ? (
            <>
              <Link href="/buyer" className={cn(buttonVariants({ variant: "ghost", size: "sm" }))}>Dashboard</Link>
              <form action={signOut}><button className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>Sign out</button></form>
            </>
          ) : (
            <>
              <Link href="/login" className={cn(buttonVariants({ variant: "ghost", size: "sm" }))}>Log in</Link>
              <Link href="/signup" className={cn(buttonVariants({ size: "sm" }))}>Sign up</Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
