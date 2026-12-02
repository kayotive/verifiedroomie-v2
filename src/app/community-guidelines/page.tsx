import type { Metadata } from "next";
import LegalPage from "@/components/LegalPage";
import { guidelines } from "@/lib/legal";

export const metadata: Metadata = {
  title: guidelines.title,
  description: guidelines.description,
};

export default function CommunityGuidelinesPage() {
  return <LegalPage doc={guidelines} />;
}