import type { Metadata } from "next";
import { LocalAuthProvider } from "@/components/auth-provider";
import "./globals.css";

export const metadata: Metadata = {
  title: "CareLens — Make sense of your report",
  description:
    "A local synthetic-data demo for preparing conversations with your care team. No real health reports are processed or saved.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" data-scroll-behavior="smooth">
      <body>
        <LocalAuthProvider>{children}</LocalAuthProvider>
      </body>
    </html>
  );
}
