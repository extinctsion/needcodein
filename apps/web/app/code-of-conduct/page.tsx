import type { Metadata } from "next";
import { LegalPage } from "@/components/legal-page";
import { CODE_OF_CONDUCT } from "@/lib/legal/code-of-conduct";
import { routes } from "@/lib/routes";

export const metadata: Metadata = {
  title: "Code of Conduct",
  description: "How we treat each other on needcode.in.",
  alternates: { canonical: routes.codeOfConduct },
};

export default function Page() {
  return <LegalPage title="Code of Conduct" markdown={CODE_OF_CONDUCT} />;
}
