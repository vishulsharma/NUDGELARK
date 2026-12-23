import "./globals.css";

export const metadata = {
  title: "Nudgelark | Agency opportunity finder",
  description:
    "Review fictional project briefs and prepare a tailored pitch in a local demo.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
