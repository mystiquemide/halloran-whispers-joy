import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import type { ReactNode } from "react";
import { HalloranLogo } from "./HalloranLogo";
import { Button } from "./ui/button";

export function Container({ children }: { children: ReactNode }) {
  return <div className="mx-auto w-full max-w-[1200px] px-4 md:px-8">{children}</div>;
}

function PublicHeader({ showBook, isHome }: { showBook: boolean; isHome: boolean }) {
  return (
    <header className="h-[73px] border-b border-divider bg-cream">
      <Container>
        <div className="flex h-[72px] items-center justify-between">
          <Link to="/" aria-label="Halloran home" className="inline-flex min-h-11 items-center">
            <HalloranLogo />
          </Link>
          <div className="flex items-center gap-6">
            {isHome && (
              <nav className="hidden items-center gap-6 md:flex">
                <a href="#how" className="inline-flex min-h-11 items-center text-[15px] font-medium text-soft-ink hover:text-ink">How it works</a>
                <a href="#prices" className="inline-flex min-h-11 items-center text-[15px] font-medium text-soft-ink hover:text-ink">Prices</a>
                <a href="#faq" className="inline-flex min-h-11 items-center text-[15px] font-medium text-soft-ink hover:text-ink">FAQ</a>
              </nav>
            )}
            {showBook && (
              <Button asChild>
                <Link to="/book">Book a repair</Link>
              </Button>
            )}
          </div>
        </div>
      </Container>
    </header>
  );
}

const ownerLinks = [
  { to: "/owner", label: "Requests" },
  { to: "/owner/today", label: "Today" },
  { to: "/owner/settings", label: "Settings" },
] as const;

function OwnerHeader() {
  const navigate = useNavigate();
  return (
    <header className="h-[73px] border-b border-divider bg-cream">
      <Container>
        <div className="flex h-[72px] items-center justify-between">
          <Link to="/owner" aria-label="Halloran requests" className="inline-flex min-h-11 items-center">
            <HalloranLogo />
          </Link>
          <nav className="flex items-center gap-3 sm:gap-5">
            {ownerLinks.map((l) => (
              <Link
                key={l.to}
                to={l.to}
                activeOptions={{ exact: true }}
                className="inline-flex min-h-11 items-center border-b-2 border-transparent text-[15px] font-medium text-warm-gray"
                activeProps={{ className: "!border-baba-red !text-ink" }}
              >
                {l.label}
              </Link>
            ))}
            <button
              type="button"
              onClick={async () => {
                await supabase.auth.signOut();
                navigate({ to: "/owner/login" });
              }}
              className="inline-flex min-h-11 items-center text-[15px] font-medium text-warm-gray"
            >
              Sign out
            </button>
          </nav>
        </div>
      </Container>
    </header>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const isOwner = pathname.startsWith("/owner") && pathname !== "/owner/login";
  const hideBook = pathname.startsWith("/book") || pathname.startsWith("/r/");
  return (
    <div className="min-h-screen bg-cream text-ink">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-[12px] focus:bg-ink focus:px-4 focus:py-2 focus:text-cream">Skip to main content</a>
      {isOwner ? <OwnerHeader /> : <PublicHeader showBook={!hideBook} isHome={pathname === "/"} />}
      <main id="main" tabIndex={-1} className="outline-none">{children}</main>
    </div>
  );
}

export function PageTitle({ children }: { children: ReactNode }) {
  return (
    <Container>
      <h1 className="text-heading py-12">{children}</h1>
    </Container>
  );
}
