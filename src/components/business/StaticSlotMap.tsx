"use client";
import { SlotPicker, type Cell, type Occupied } from "@/components/admin/SlotPicker";

/** Read-only plot map (pricing page). */
export function StaticSlotMap({ slots, occupied }: { slots: Cell[]; occupied: Occupied[] }) {
  return <SlotPicker slots={slots} occupied={occupied} value={null} onChange={() => {}} className="h-[300px] sm:h-[360px]" />;
}
