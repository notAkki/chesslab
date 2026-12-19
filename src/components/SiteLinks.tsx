import Link from "@/components/Link";

export function SiteFooter() {
  return (
    <footer className="footer">
      <nav className="footer-links" aria-label="Footer">
        <Link href="/">Game review</Link>
        <Link href="/history">History</Link>
        <Link href="/puzzles">Puzzles</Link>
        <Link href="/credits">Credits and privacy</Link>
      </nav>
    </footer>
  );
}
