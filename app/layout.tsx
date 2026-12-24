import "./globals.css";

export const metadata = {
  title: "Nudgelark | Agency opportunity review",
  description:
    "Record permitted project briefs in a private agency workspace and review opportunities with your team.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
