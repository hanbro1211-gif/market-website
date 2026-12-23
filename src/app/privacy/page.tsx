import { InfoPage } from "@/components/layout/info-page";

export const metadata = { title: "Privacy policy" };

export default function Page() {
  return (
    <InfoPage title="Privacy policy" draft={true}>
      <p>Planned sections: data collected (account, usage, search queries), purposes, processors (Supabase, hosting, email, payments), retention, international transfers, user rights, contact.</p>
    </InfoPage>
  );
}
