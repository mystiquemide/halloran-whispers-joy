import { createFileRoute, Outlet, redirect, useNavigate, useRouterState } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { Container } from "@/components/AppShell";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/owner")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    if (location.pathname === "/owner/login") return { isOwner: false };
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) {
      throw redirect({ to: "/owner/login", search: { next: location.href } });
    }
    const { data: roles } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", data.user.id)
      .eq("role", "owner");
    return { isOwner: (roles?.length ?? 0) > 0 };
  },
  component: OwnerLayout,
});

function OwnerLayout() {
  const { isOwner } = Route.useRouteContext();
  const navigate = useNavigate();
  const isLogin = useRouterState({ select: (s) => s.location.pathname }) === "/owner/login";
  if (isOwner || isLogin) return <Outlet />;
  return (
    <Container>
      <div className="py-16">
        <h1 className="text-heading">This account can't open Sam's tools.</h1>
        <Button
          className="mt-6"
          onClick={async () => {
            await supabase.auth.signOut();
            navigate({ to: "/owner/login" });
          }}
        >
          Sign out
        </Button>
      </div>
    </Container>
  );
}
