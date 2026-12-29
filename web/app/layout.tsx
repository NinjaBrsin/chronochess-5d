import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ChronoChess 5D",
  description: "Browser-based 5D Multiverse Chess with Rust + WebAssembly AI",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased bg-neutral-950 text-neutral-100">
        {children}
      </body>
    </html>
  );
}
