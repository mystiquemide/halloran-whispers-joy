import { createFileRoute } from "@tanstack/react-router";
import { PageTitle } from "@/components/AppShell";

export const Route = createFileRoute("/owner/settings")({
  head: () => ({
    meta: [
      { title: "Settings | Halloran Appliance Repair" },
      { name: "description", content: "Book a washer, dishwasher or oven repair in Stockport with a voice note and a photo. Sam turns up with the right part." },
      { property: "og:title", content: "Settings | Halloran Appliance Repair" },
      { property: "og:description", content: "Book a washer, dishwasher or oven repair in Stockport with a voice note and a photo. Sam turns up with the right part." },
    ],
  }),
  component: () => <PageTitle>Settings</PageTitle>,
});
