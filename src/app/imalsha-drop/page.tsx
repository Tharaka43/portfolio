import type { Metadata } from "next";
import ImalshaDropClient from "@/components/media/ImalshaDropClient";

export const metadata: Metadata = {
  title: "Creator Media Studio — Learn Japanese with Imalsha Ranathunga",
  description:
    "Private original-quality video upload studio for Learn Japanese with Imalsha Ranathunga.",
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

export default function ImalshaDropPage() {
  return <ImalshaDropClient />;
}
