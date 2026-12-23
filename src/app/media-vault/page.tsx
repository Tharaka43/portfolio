import type { Metadata } from "next";
import MediaVaultClient from "@/components/media/MediaVaultClient";

export const metadata: Metadata = {
  title: "Admin Media Vault — A H T K PATHMADEWA",
  description: "Private media download and storage management dashboard.",
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: {
      index: false,
      follow: false,
    },
  },
};

export default function MediaVaultPage() {
  return <MediaVaultClient />;
}
