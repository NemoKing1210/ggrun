import { PageTransition } from "@/components/ui/PageTransition";

export default function FieldLayout({ children }: { children: React.ReactNode }) {
  return <main className="game-screen"><PageTransition>{children}</PageTransition></main>;
}
