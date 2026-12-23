import Link from "next/link";
import { confirmEmail } from "./actions";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";
export const metadata = {title:"Verify your email",robots:{index:false,follow:false}};
export default async function ConfirmPage({searchParams}:{searchParams:Promise<{token_hash?:string}>}) {
  const {token_hash} = await searchParams;
  const valid = typeof token_hash === "string" && /^[a-zA-Z0-9_-]{16,256}$/.test(token_hash);
  return <main className="mx-auto max-w-md px-4 py-16">
    <h1 className="text-2xl font-semibold">Verify your MediaFlicker account</h1>
    {valid ? <>
      <p className="mt-3 text-sm text-navy-500">Confirm your email address to finish setting up your account and open your dashboard.</p>
      <form action={confirmEmail} className="mt-6">
        <input type="hidden" name="token_hash" value={token_hash}/>
        <Button type="submit">Verify email</Button>
      </form>
    </> : <p className="mt-3 text-sm text-navy-500">This verification link is invalid or incomplete.</p>}
    <p className="mt-6 text-sm"><Link className="text-accent" href="/login">Back to log in</Link></p>
  </main>;
}
