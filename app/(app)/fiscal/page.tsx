import { redirect } from "next/navigation";
import { FiscalSettingsManager } from "@/components/fiscal-settings-manager";
import { getCurrentUser } from "@/lib/auth";
import { PERMISSIONS } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export default async function FiscalPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!user.permissions.includes(PERMISSIONS.SETTINGS_MANAGE)) redirect("/dashboard");
  return <FiscalSettingsManager />;
}
