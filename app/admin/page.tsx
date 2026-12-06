import Link from "next/link";
import path from "node:path";
import { demoDuplicates } from "@/lib/database/demo-admin";
import { getAdminAccess } from "@/lib/auth/admin";
import { loadDemoCatalog } from "@/lib/database/demo-catalog";
import { getIntegrationStatus, getSimulation } from "@/lib/config/env";
import { EmptyState } from "@/components/ui/EmptyState";
import { AdminScreens } from "@/components/admin/AdminScreens";
import { pickAdminCatalog, type AdminData } from "@/components/admin/admin-data";

export const dynamic = "force-dynamic";
export const metadata = { title: "Admin" };

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ tab?: string; week?: string }> }) {
  const access = await getAdminAccess();
  if (access.kind === "denied")
    return (
      <EmptyState title="Admin access required" body={access.reason}>
        <Link className="btn" href="/auth">
          Sign in
        </Link>
      </EmptyState>
    );
  const sp = await searchParams;
  const data: AdminData = {
    catalog: pickAdminCatalog(loadDemoCatalog()),
    duplicates: sp.tab === "duplicates" ? await demoDuplicates(path.join(process.cwd(), "fixtures/demo")) : { postsSkipped: 0, cases: [] },
    integrations: getIntegrationStatus().integrations,
  };
  return <AdminScreens tab={sp.tab} week={sp.week} sim={access.kind === "demo" && getSimulation().admin} demoBanner={access.kind === "demo"} data={data} />;
}
