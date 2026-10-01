import { createFileRoute } from "@tanstack/react-router";
import { PageTitle } from "@/components/AppShell";

export const Route = createFileRoute("/book/read")({
  head: () => ({
    meta: [
      { title: "Check your job | Halloran Appliance Repair" },
      { name: "description", content: "Book a washer, dishwasher or oven repair in Stockport with a voice note and a photo. Sam turns up with the right part." },
      { property: "og:title", content: "Check your job | Halloran Appliance Repair" },
      { property: "og:description", content: "Book a washer, dishwasher or oven repair in Stockport with a voice note and a photo. Sam turns up with the right part." },
    ],
  }),
  component: () => <PageTitle>Here's what Sam will see</PageTitle>,
});
