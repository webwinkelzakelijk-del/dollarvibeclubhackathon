"use client";
import { useRouter } from "next/navigation";
import { Toasts, useToasts } from "@/components/ui/Toast";
import { MyRoom } from "../MyRoom";
import type { DraftsDTO } from "../dto";
import { useOwnerLive } from "./useOwnerLive";

export function RoomClient({ drafts, canBuild }: { drafts: DraftsDTO; canBuild: boolean }) {
  const router = useRouter();
  const { toasts, push } = useToasts();
  useOwnerLive({ roomId: drafts.room?.id ?? null, waitingForAgent: false });
  return (
    <>
      <MyRoom key={drafts.versions.map((v) => v.id + v.status).join()} drafts={drafts} canBuild={canBuild} notify={push} onSubmitted={() => router.refresh()} />
      <Toasts toasts={toasts} />
    </>
  );
}
