import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { UserRound } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { buttonVariants } from "@/components/ui/button";
import { signOut } from "@/app/actions";
import { cn } from "@/lib/utils";
import { isConfigured } from "@/lib/marketplace/queries";
import { defaultDashboard } from "@/lib/auth/account-routing";
import type { AppRole } from "@/lib/auth/roles-shared";
import { SearchBar } from "@/components/marketplace/search-bar";

export const BRAND = "Mediaflicker";

export async function SiteHeader() {
  let email: string | null = null;
  let dashboard = "/buyer";
  if (isConfigured()) {
    try {
      const supabase = await createClient();
      const user = (await supabase.auth.getUser()).data.user;
      email = user?.email ?? null;
      if (user) {
        const { data } = await supabase.from("user_roles").select("role").eq("user_id", user.id);
        dashboard = defaultDashboard((data ?? []).map(r => r.role as AppRole));
      }
    } catch (err) {
      unstable_rethrow(err);
      email = null;
    }
  }

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/90">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4 sm:px-6">
        <Link href="/" className="shrink-0 text-lg font-semibold tracking-tight text-navy-950">{BRAND}</Link>
        <div className="hidden max-w-xl flex-1 md:block"><SearchBar /></div>
        <nav aria-label="Primary" className="ml-auto hidden gap-5 text-sm text-navy-700 lg:flex">
          <Link href="/#categories" className="hover:text-navy-950">Categories</Link>
          <Link href="/pricing" className="hover:text-navy-950">Pricing</Link>
          <Link href={email ? "/contributor" : "/signup?contributor=1"} className="hover:text-navy-950">Sell your work</Link>
        </nav>
        <div className="ml-auto flex items-center gap-2 lg:ml-0">
          {email ? (
            <details className="relative">
              <summary aria-label="Open account menu" title="Account" className="flex h-10 w-10 cursor-pointer list-none items-center justify-center rounded-full border border-line text-navy-800 hover:bg-gray-50 [&::-webkit-details-marker]:hidden">
                <UserRound size={19} aria-hidden="true" />
              </summary>
              <div className="absolute right-0 z-50 mt-2 w-72 rounded-md border border-line bg-white p-3 shadow-lg">
                <p className="text-xs text-navy-500">Signed in as</p>
                <p className="mt-1 break-all text-sm font-medium text-navy-950">{email}</p>
                <div className="my-3 border-t border-line" />
                <Link href={dashboard} className="block rounded px-3 py-2 text-sm hover:bg-gray-50">My dashboard</Link>
                <Link href="/account/settings" className="block rounded px-3 py-2 text-sm hover:bg-gray-50">Account settings</Link>
                <form action={signOut} className="mt-2 border-t border-line pt-2"><button className="w-full rounded px-3 py-2 text-left text-sm text-red-700 hover:bg-red-50">Sign out</button></form>
              </div>
            </details>
          ) : (
            <>
              <Link href="/login" className={cn(buttonVariants({ variant: "ghost", size: "sm" }))}>Log in</Link>
              <Link href="/signup" className={cn(buttonVariants({ size: "sm" }))}>Sign up</Link>
            </>
          )}
        </div>
      </div>

      <div className="border-t border-line/70 px-4 pb-3 pt-2 md:hidden">
        <SearchBar />
        <nav aria-label="Mobile" className="mt-3 flex items-center gap-2 overflow-x-auto pb-0.5 text-sm">
          <Link href="/#categories" className="shrink-0 rounded-full bg-gray-100 px-3 py-1.5 font-medium text-navy-800">Explore</Link>
          <Link href="/search?type=image" className="shrink-0 rounded-full px-3 py-1.5 text-navy-600 hover:bg-gray-100">Images</Link>
          <Link href="/search?type=video" className="shrink-0 rounded-full px-3 py-1.5 text-navy-600 hover:bg-gray-100">Video</Link>
          <Link href="/search?type=vector" className="shrink-0 rounded-full px-3 py-1.5 text-navy-600 hover:bg-gray-100">Vectors</Link>
          <Link href="/pricing" className="shrink-0 rounded-full px-3 py-1.5 text-navy-600 hover:bg-gray-100">Pricing</Link>
          <Link href={email ? "/contributor" : "/signup?contributor=1"} className="shrink-0 rounded-full px-3 py-1.5 text-navy-600 hover:bg-gray-100">Sell work</Link>
        </nav>
      </div>
    </header>
  );
}
