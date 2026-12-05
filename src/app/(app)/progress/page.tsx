import { BuildProgressPage } from "@/components/build-progress";
import { PageHeader } from "@/components/ui";
import { requirePageAccess } from "@/lib/page-auth";

export const metadata = { title: "Build Progress — Hifeh Tasty Kitchen" };

export default async function ProgressPage() {
  await requirePageAccess("/progress");
  return (
    <>
      <PageHeader
        title="Build Progress"
        description="Delivery status for the store and sales modules, phase by phase."
      />
      <BuildProgressPage />
    </>
  );
}
