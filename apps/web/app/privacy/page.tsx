import type { Metadata } from "next";
import { LegalPage } from "@/components/legal-page";
import { PRIVACY } from "@/lib/legal/privacy";
import { routes } from "@/lib/routes";

export const metadata: Metadata = {
  title: "Privacy policy",
  description: "What needcode.in stores about you, and why.",
  alternates: { canonical: routes.privacy },
};

export default function Page() {
  return <LegalPage title="Privacy policy" markdown={PRIVACY} />;
}
