import { InfoPage } from "@/components/layout/info-page";

export const metadata = { title: "FAQ" };

export default function Page() {
  return (
    <InfoPage title="FAQ" draft={false}>
      <h2 className="font-semibold text-navy-950">Can I buy or download assets today?</h2>
      <p>Not yet. Browsing, favorites and collections are available; licensing and checkout are planned.</p>
      <h2 className="font-semibold text-navy-950">How do I become a contributor?</h2>
      <p>Create an account and apply from your dashboard. Uploads, identity verification and payouts are planned for upcoming releases.</p>
      <h2 className="font-semibold text-navy-950">Will AI-generated content be accepted?</h2>
      <p>The intended policy is that AI-generated work is allowed when it is clearly disclosed and meets the same quality, safety and rights requirements as any other submission.</p>
      <h2 className="font-semibold text-navy-950">Will submissions be reviewed?</h2>
      <p>Yes, that is the design: automated checks plus human review for uncertain or sensitive cases. This is not live yet.</p>
    </InfoPage>
  );
}
