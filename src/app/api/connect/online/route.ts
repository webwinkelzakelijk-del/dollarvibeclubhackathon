import { open } from "@/features/connect/server/http";
import { listOnline } from "@/features/connect/server/presence";

export const dynamic = "force-dynamic";

/** GET — "People here now". Guests: member count only. Members: list (friends first), hidden members excluded. */
export const GET = open(async ({ user }) => listOnline(user));
