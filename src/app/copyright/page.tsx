import { InfoPage } from "@/components/layout/info-page";

export const metadata = { title: "Copyright policy" };

export default function Page() {
  return (
    <InfoPage title="Copyright policy" draft={true}>
      <p>Planned sections: ownership declarations, notice-and-takedown procedure, counter-notice, repeat-infringer policy, designated contact. Copyright matches found by automated tools are treated as risk indicators for review, not findings of infringement.</p>
    </InfoPage>
  );
}
