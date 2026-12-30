import Image from "next/image";
import Link from "next/link";
import { BRAND } from "./site-header";

const LINKS = [["About", "/about"], ["FAQ", "/faq"], ["Pricing", "/pricing"], ["Terms", "/terms"], ["Privacy", "/privacy"], ["Copyright policy", "/copyright"]] as const;

export function SiteFooter() {
  return (
    <footer className="mt-24 border-t border-line">
      <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-10 text-sm text-navy-500 sm:px-6 md:flex-row md:justify-between">
        <div className="flex flex-col gap-2"><Link href="/" aria-label="MediaFlicker home" className="w-fit"><Image src="/mediaflicker-logo.svg" alt="MediaFlicker — Stock media. Made easy." width={600} height={150} className="h-9 w-auto max-w-[165px]" /></Link><p>© {new Date().getFullYear()} {BRAND}</p></div>
        <ul className="flex flex-wrap gap-x-5 gap-y-2">
          {LINKS.map(([label, href]) => <li key={href}><Link className="hover:text-navy-950" href={href}>{label}</Link></li>)}
        </ul>
      </div>
    </footer>
  );
}
