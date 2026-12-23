import { InfoPage } from "@/components/layout/info-page";

export const metadata = { title: "Terms of use" };

export default function Page() {
  return (
    <InfoPage title="Terms of use" draft={true}>
      <p>Planned sections: account rules, contributor obligations, licence grants, prohibited content, payments and refunds, termination, liability, governing law.</p>
    </InfoPage>
  );
}
