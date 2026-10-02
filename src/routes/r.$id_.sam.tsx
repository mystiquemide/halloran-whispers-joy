import { createFileRoute, notFound } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMemo } from "react";
import { DetailPane, type DetailApi } from "@/components/RequestDetail";
import { getSamView, samApprove, samDecline, samSlots } from "@/lib/sam-view.functions";

const desc = "Try the owner side of Halloran Appliance Repair: see one repair request the way Sam sees it, then approve, adjust or decline it.";

export const Route = createFileRoute("/r/$id_/sam")({
  head: () => ({
    meta: [
      { title: "Sam's view | Halloran Appliance Repair" },
      { name: "description", content: desc },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Sam's view | Halloran Appliance Repair" },
      { property: "og:description", content: desc },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: async ({ params }) => {
    if (!/^[a-f0-9]{32,128}$/i.test(params.id)) throw notFound();
    const d = await getSamView({ data: { token: params.id } });
    if (!d) throw notFound();
    return d;
  },
  component: SamView,
});

function SamView() {
  const { id: token } = Route.useParams();
  const initial = Route.useLoaderData();
  const fetchView = useServerFn(getSamView);
  const approve = useServerFn(samApprove);
  const decline = useServerFn(samDecline);
  const slots = useServerFn(samSlots);
  const api = useMemo<DetailApi>(
    () => ({
      fetch: async () => {
        const d = await fetchView({ data: { token } });
        if (!d) throw new Error("This booking link is not valid.");
        return d;
      },
      approve: (adjust) => approve({ data: { token, adjust } }),
      decline: (reason) => decline({ data: { token, reason } }),
      slots: (job_minutes, parts) => slots({ data: { token, job_minutes, parts } }),
    }),
    [token, fetchView, approve, decline, slots],
  );

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <p className="mb-5 rounded-2xl bg-blush px-4 py-3 text-[15px] text-ink">
        You're seeing this booking the way Sam sees it. Tap Approve to confirm it as Sam.
      </p>
      <DetailPane id={initial.id} api={api} onChanged={() => {}} />
    </div>
  );
}
