import { redirect } from "next/navigation";
import { PrinterSettingsManager } from "@/components/printer-settings-manager";
import { getCurrentUser } from "@/lib/auth";
import { PERMISSIONS } from "@/lib/permissions";

export default async function PrintersPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!user.permissions.includes(PERMISSIONS.SETTINGS_MANAGE)) redirect("/dashboard");
  return <PrinterSettingsManager />;
}
