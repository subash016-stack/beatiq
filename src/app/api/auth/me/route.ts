import { jsonOk } from "@/lib/api-response";
import { resolveServerSession } from "@/infrastructure/auth/resolve-session";

export async function GET() {
  const session = await resolveServerSession();
  return jsonOk({ user: session });
}
