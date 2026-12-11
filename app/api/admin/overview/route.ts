import { NextResponse } from "next/server";
import { listAccounts, listPresentations } from "@/lib/store";
import { listActivity } from "@/lib/activity";
import { requireAdmin } from "@/lib/admin-server";
import { filledUnitCount, photoCount, sectionCount } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * GET: admin overview — every presentation (submitted first, newest
 * first) with its owner's name, and the newest activity entries.
 * Admin-only (PIN cookie). The full presentation data (sections +
 * photos) is included so the admin can review a submission in detail;
 * this endpoint is never exposed to students.
 */
export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;
  try {
    const items = await listPresentations();
    const accounts = await listAccounts();
    const accountOf = (accountId: string | null) => {
      const a = accounts.find((x) => x.id === accountId);
      return a ? { id: a.id, name: a.name } : null;
    };
    const submissions = items.map((p) => ({
      id: p.id,
      studentName: p.studentName,
      roll: p.roll,
      regNo: p.regNo,
      session: p.session,
      status: p.status,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
      filledUnits: filledUnitCount(p),
      sections: sectionCount(p),
      photos: photoCount(p),
      account: accountOf(p.accountId),
      // Full detail for the admin's review view:
      units: p.units,
      institute: p.institute,
      institutePlace: p.institutePlace,
      office: p.office,
      year: p.year,
      area: p.area,
      theme: p.theme,
      coverDesign: p.coverDesign,
    }));
    submissions.sort((a, b) => {
      if (a.status !== b.status) return a.status === "submitted" ? -1 : 1;
      return a.updatedAt < b.updatedAt ? 1 : -1;
    });
    const activity = await listActivity(200);
    return NextResponse.json({ submissions, activity });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "তথ্য পড়া যায়নি।" }, { status: 500 });
  }
}
