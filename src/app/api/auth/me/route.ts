import { jsonOk } from "@/lib/api-response";
import { getServerSession } from "@/infrastructure/auth/session";

export async function GET() {
  const session = await getServerSession();
  return jsonOk({ user: session });
}
