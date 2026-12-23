import Link from "next/link";
import { ContributorShell } from "@/components/contributor/shell";
import { PrivateTestUpload } from "@/components/contributor/private-test-upload";
import { UploadCenter } from "@/components/contributor/upload-center";
import { requireRole } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";
import { supabaseStorageMode } from "@/lib/storage/supabase-private";
import { uploadProcessingConfigured } from "@/lib/processing/config";

export const metadata = { title: "Upload" };

export default async function UploadPage() {
  const { user } = await requireRole(["contributor"]);
  const supabase = await createClient();
  const { data: p } = await supabase.from("contributor_profiles").select("terms_accepted_at").eq("user_id", user.id).maybeSingle();
  const ready = !supabaseStorageMode() && Boolean(p?.terms_accepted_at) && uploadProcessingConfigured();
  const { data: testIntake } = await supabase.rpc("private_test_intake_enabled");
  const testReady = !ready && Boolean(p?.terms_accepted_at) && testIntake === true;
  return (
    <ContributorShell>
      <h1 className="mb-6 text-2xl font-semibold">Upload center</h1>
      {!p?.terms_accepted_at && <p role="status" className="mb-6 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">Accept the contributor terms in <Link className="underline" href="/contributor/settings">Profile settings</Link> before uploading.</p>}
      {!uploadProcessingConfigured() && !testReady && <p role="status" className="mb-6 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">Uploads are temporarily unavailable while storage and automatic watermark processing are being configured.</p>}
      {ready && <UploadCenter />}
      {testReady && <PrivateTestUpload />}
    </ContributorShell>
  );
}

