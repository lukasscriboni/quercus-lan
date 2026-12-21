import { redirect } from "next/navigation";
import { PaymentMethodsManager } from "@/components/payment-methods-manager";
import { getCurrentUser } from "@/lib/auth";
import { PERMISSIONS } from "@/lib/permissions";

export default async function PaymentMethodsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!user.permissions.includes(PERMISSIONS.SETTINGS_MANAGE)) redirect("/dashboard");
  return <PaymentMethodsManager />;
}
