import { connection } from "next/server";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/guards";
import { routes } from "@/config/app";

/**
 * Company Documents route requires admin role (denying non-admins to /unauthorized)
 * before redirecting admins to Customers Management (/customers).
 */
export default async function CompanyDocumentsPage() {
  await connection();
  await requireRole(["admin"]);
  redirect(routes.customers);
}
