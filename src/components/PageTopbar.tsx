import Link from "@/components/Link";
import { SITE_NAME } from "@/lib/brand";
import { Logo } from "./Logo";
import { ThemeToggle } from "./ThemeToggle";

/** The top bar of the pages outside the app (how it works, the extension, the labels). */
export function PageTopbar({ back = "Back to the board" }: { back?: string }) {
  return (
    <header className="topbar">
      <Link href="/" className="topbar-brand" aria-label={`${SITE_NAME} home`}>
        <Logo size={34} animate={false} />
      </Link>
      <nav className="topbar-nav" aria-label="Site">
        <Link className="navlink navlink-wide" href="/">
          {back}
        </Link>
        <ThemeToggle />
      </nav>
    </header>
  );
}
