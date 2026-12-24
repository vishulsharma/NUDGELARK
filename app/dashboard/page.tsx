import Workspace from "./workspace";
export const metadata = {
  title: "Demo dashboard | Nudgelark",
  description: "Explore fictional opportunities, matching and pitch review in the Nudgelark demo.",
  robots: { index: false, follow: false },
};
export default function Dashboard() {
  return <Workspace />;
}
