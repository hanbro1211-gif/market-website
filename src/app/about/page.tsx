import { InfoPage } from "@/components/layout/info-page";

export const metadata = { title: "About" };

export default function Page() {
  return (
    <InfoPage title="About" draft={false}>
      <p>Mediaflicker is being built as an international marketplace where contributors upload images, video and vectors and buyers license them.</p>
      <p>The platform is under active development. Features described on this site are only live once they appear in the product.</p>
    </InfoPage>
  );
}
