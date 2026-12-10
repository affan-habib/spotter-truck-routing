import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

/** Variable font: one file covers the regular, medium, semibold and bold weights in use. */
const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Weather-Aware Truck Routing",
  description: "Choose the safest truck route by weather risk, load weight and travel time.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${inter.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
