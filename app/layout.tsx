import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "BookMyShow MVP",
  description: "Simple movie seat booking dashboard",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
