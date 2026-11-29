import type { Metadata } from "next";
import { LegalPage } from "@/components/legal-page";
import { TERMS } from "@/lib/legal/terms";
import { routes } from "@/lib/routes";

export const metadata: Metadata = {
  title: "Terms of use",
  description: "The rules for using needcode.in.",
  alternates: { canonical: routes.terms },
};

export default function Page() {
  return <LegalPage title="Terms of use" markdown={TERMS} />;
}
