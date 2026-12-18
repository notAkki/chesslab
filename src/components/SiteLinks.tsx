import Link from "@/components/Link";
import { SOURCE_URL } from "@/lib/brand";
import { LANDINGS } from "@/lib/landing";
import { AddToChrome } from "./AddToChrome";
import { Logo } from "./Logo";

/** The author's site. */
export const AUTHOR_URL = "https://ayushman.rocks";

export function SiteCredit({ className = "navlink" }: { className?: string }) {
  return (
    <a className={className} href={AUTHOR_URL} target="_blank" rel="noopener">
      Built by Ayushman
    </a>
  );
}

export function SiteFooter() {
  return (
    <footer className="footer">
      <div className="footer-brand">
        <Logo size={26} animate={false} />
        <p>
          Stockfish 19 runs in your browser. Games and photos stay on your device unless you share a review; visits are only counted, anonymously and without cookies.
        </p>
      </div>
      <div className="footer-navs">
        {/* Every page of the site, so people (and search engines) find each from any other. */}
        <nav className="footer-links" aria-label="Tools">
          <Link href="/">Game review</Link>
          {LANDINGS.map((p) => (
            <Link key={p.path} href={p.path}>
              {p.name}
            </Link>
          ))}
          <Link href="/games">Top players&apos; games, reviewed</Link>
          <Link href="/puzzles">Puzzles from your games</Link>
          <Link href="/history">Your game history</Link>
        </nav>
        <nav className="footer-links" aria-label="Footer">
          <Link href="/credits">How it works, licences and privacy</Link>
          <AddToChrome from="footer" icon={false}>
            Chrome Web Store
          </AddToChrome>
          <a href={SOURCE_URL} target="_blank" rel="noopener">
            Source code
          </a>
          <a href={AUTHOR_URL} target="_blank" rel="noopener">
            Built by Ayushman
          </a>
        </nav>
      </div>
    </footer>
  );
}
