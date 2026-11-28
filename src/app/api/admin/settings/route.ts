import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";

const updateSchema = z.object({
  storage: z.string().min(1),
  bridge: z.string().min(1),
  networkMode: z.enum(["static", "dhcp"]),
  // Empty string disables the Wi-Fi option
  wifiBridge: z
    .string()
    .trim()
    .max(32)
    .regex(/^[a-zA-Z0-9_.-]*$/)
    .transform((v) => v || null),
});

export async function GET() {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const settings = await db.settings.upsert({
    where: { id: "global" },
    create: { id: "global", storage: "local-lvm", bridge: "vmbr0" },
    update: {},
  });

  return NextResponse.json(settings);
}

export async function PUT(req: NextRequest) {
  const session = await requireAdmin();
  if (!session) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json();
  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  // Fetch previous values for the audit diff
  const previous = await db.settings.findUnique({ where: { id: "global" } });

  const settings = await db.settings.upsert({
    where: { id: "global" },
    create: { id: "global", ...parsed.data },
    update: parsed.data,
  });

  audit(session.user, "SETTINGS_UPDATE", "global", {
    storage: { from: previous?.storage ?? null, to: settings.storage },
    bridge: { from: previous?.bridge ?? null, to: settings.bridge },
    networkMode: { from: previous?.networkMode ?? null, to: settings.networkMode },
    wifiBridge: { from: previous?.wifiBridge ?? null, to: settings.wifiBridge },
  });

  return NextResponse.json(settings);
}
