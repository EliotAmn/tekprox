import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth/options";
import { db } from "@/lib/db";
import { getUsageMap } from "@/lib/quota-server";
import { redirect } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CreateInstanceForm } from "@/components/instances/create-instance-form";

export default async function NewInstancePage() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect("/login");

  // Admins see all groups; regular users only see their own memberships.
  const groups = session.user.isAdmin
    ? await db.group.findMany({ orderBy: { name: "asc" } })
    : await db.groupMember
        .findMany({
          where: { userId: session.user.id },
          include: { group: true },
          orderBy: { group: { name: "asc" } },
        })
        .then((ms) => ms.map((m) => m.group));

  if (groups.length === 0) {
    return (
      <div>
        <h1 className="text-2xl font-bold mb-4">New Instance</h1>
        <p className="text-muted-foreground">
          {session.user.isAdmin
            ? "No groups exist yet. Create a group first."
            : "You are not assigned to a group. Contact an admin."}
        </p>
      </div>
    );
  }

  // Admins get the full user list with group memberships so they can create on behalf of another user
  const adminUsers = session.user.isAdmin
    ? await db.user.findMany({
        select: {
          id: true,
          name: true,
          email: true,
          groups: {
            include: {
              group: {
                select: {
                  id: true,
                  name: true,
                  maxRamMb: true,
                  maxCpuCores: true,
                  maxDiskGb: true,
                  maxSwapMb: true,
                  maxInstances: true,
                  network: true,
                },
              },
            },
          },
        },
        orderBy: { email: "asc" },
      })
    : null;

  const settings = await db.settings.findUnique({ where: { id: "global" } });
  // Per-student usage; admins need everyone's to warn when creating on someone's behalf
  const usage = await getUsageMap(session.user.isAdmin ? {} : { userId: session.user.id });

  return (
    <div className="max-w-lg">
      <h1 className="text-2xl font-bold mb-6">New Instance</h1>
      <Card>
        <CardHeader>
          <CardTitle>Instance Configuration</CardTitle>
        </CardHeader>
        <CardContent>
          <CreateInstanceForm
            groups={groups}
            adminUsers={adminUsers}
            wifiAvailable={!!settings?.wifiBridge}
            currentUserId={session.user.id}
            usage={usage}
          />
        </CardContent>
      </Card>
    </div>
  );
}
