import { requireApiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getFiscalReadiness } from "@/lib/fiscal";
import { PERMISSIONS } from "@/lib/permissions";

export async function GET() {
  const auth = await requireApiUser(PERMISSIONS.CASH_VIEW);
  if ("error" in auth) return auth.error;
  const state = await getFiscalReadiness(db, auth.user.organizationId);
  const environment = state.settings?.environment ?? "SIMULATION";
  const ready = environment === "SIMULATION" ? state.readyForSimulation : environment === "PRODUCTION" ? state.readyForProduction : state.readyForHomologation;
  return Response.json({ enabled: Boolean(state.settings?.enabled), environment, ready, configured: state.identityComplete, certificateConfigured: state.certificateConfigured });
}
