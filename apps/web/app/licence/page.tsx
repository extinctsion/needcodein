import type { Metadata } from "next";
import { LegalPage } from "@/components/legal-page";
import { LICENCE } from "@/lib/legal/licence";
import { routes } from "@/lib/routes";

export const metadata: Metadata = {
  title: "Article licence",
  description: "What CC BY-SA 4.0 means for articles on needcode.in.",
  alternates: { canonical: routes.licence },
};

export default function Page() {
  return <LegalPage title="Article licence" markdown={LICENCE} />;
}
