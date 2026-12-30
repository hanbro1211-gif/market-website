import Image from "next/image";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { buttonVariants } from "@/components/ui/button";
import { signOut } from "@/app/actions";
import { cn } from "@/lib/utils";
import { isConfigured } from "@/lib/marketplace/queries";
import { defaultDashboard } from "@/lib/auth/account-routing";
import type { AppRole } from "@/lib/auth/roles-shared";
import { SearchBar } from "@/components/marketplace/search-bar";

export const BRAND = "MediaFlicker"; // mediaflicker.com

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
      email = null; // never let an auth lookup take the whole layout down
    }
  }
  return (
    <header className="border-b border-line bg-white">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4 sm:px-6">
        <Link href="/" aria-label="MediaFlicker home" className="shrink-0"><Image src="/mediaflicker-logo.svg" alt="MediaFlicker — Stock media. Made easy." width={600} height={150} priority className="h-11 w-auto max-w-[190px] sm:max-w-[220px]" /></Link>
        <div className="hidden max-w-xl flex-1 md:block"><SearchBar /></div>
        <nav aria-label="Primary" className="ml-auto hidden gap-5 text-sm text-navy-700 lg:flex">
          <Link href="/#categories" className="hover:text-navy-950">Categories</Link>
          <Link href="/pricing" className="hover:text-navy-950">Pricing</Link>
          <Link href={email ? "/contributor" : "/signup?contributor=1"} className="hover:text-navy-950">Sell your work</Link>
        </nav>
        <div className="ml-auto flex items-center gap-2 lg:ml-0">
          <Link href="/search" className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "md:hidden")}>Search</Link>
          {email ? (
            <>
              <Link href={dashboard} className={cn(buttonVariants({ variant: "ghost", size: "sm" }))}>{dashboard === "/contributor" ? "Contributor dashboard" : "Dashboard"}</Link>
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

