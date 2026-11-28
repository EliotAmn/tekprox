"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Loader2, ChevronsUpDown, Check, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import { EMPTY_USAGE, quotaViolations, remaining, type Usage } from "@/lib/quota";

interface OsTemplate {
  id: string;
  name: string;
  template: string;
}

interface Group {
  id: string;
  name: string;
  maxRamMb: number;
  maxCpuCores: number;
  maxDiskGb: number;
  maxSwapMb: number;
  maxInstances: number;
  network: string;
}

interface AdminUser {
  id: string;
  name: string | null;
  email: string | null;
  groups: { group: Group }[];
}

const schema = z.object({
  name: z.string().min(1).max(64).regex(/^[a-z0-9-]+$/, {
    message: "Only lowercase letters, digits, and hyphens",
  }),
  groupId: z.string().min(1, "Please select a group"),
  ramMb: z.coerce.number().int().min(128),
  cpuCores: z.coerce.number().int().min(1),
  diskGb: z.coerce.number().int().min(1),
  swapMb: z.coerce.number().int().min(0),
  osTemplate: z.string().min(1),
  targetUserId: z.string().optional(),
  network: z.enum(["wired", "wifi"]),
});

type FormData = z.infer<typeof schema>;

interface Props {
  groups: Group[];
  adminUsers?: AdminUser[] | null;
  // Admin-only network override (only when a Wi-Fi bridge is configured)
  wifiAvailable?: boolean;
  currentUserId: string;
  /** Per-student usage keyed "userId:groupId" */
  usage: Record<string, Usage>;
}

export function CreateInstanceForm({
  groups,
  adminUsers,
  wifiAvailable = false,
  currentUserId,
  usage,
}: Props) {
  const router = useRouter();
  const qc = useQueryClient();

  const isAdmin = adminUsers != null;

  const [targetUserId, setTargetUserId] = useState<string>("");
  const [userPopoverOpen, setUserPopoverOpen] = useState(false);

  // groups prop is always the relevant list: all groups for admins, own groups for regular users.
  const effectiveGroups: Group[] = groups;

  const [selectedGroupId, setSelectedGroupId] = useState<string>(effectiveGroups[0]?.id ?? "");
  const selectedGroup = effectiveGroups.find((g) => g.id === selectedGroupId) ?? effectiveGroups[0];

  // Group limits are a per-student budget: show and cap what the owner has left
  const usedIn = (g: Group | undefined) =>
    (g && usage[`${targetUserId || currentUserId}:${g.id}`]) || EMPTY_USAGE;
  const used = usedIn(selectedGroup);
  const left = selectedGroup
    ? remaining(selectedGroup, used)
    : { ramMb: 512, cpuCores: 1, diskGb: 8, swapMb: 0 };
  const maxRamMb = left.ramMb;
  const maxCpuCores = left.cpuCores;
  const maxDiskGb = left.diskGb;
  const maxSwapMb = selectedGroup && selectedGroup.maxSwapMb > 0 ? left.swapMb : 0;

  const { data: templates = [], isLoading: isLoadingTemplates } = useQuery<OsTemplate[]>({
    queryKey: ["templates"],
    queryFn: () => fetch("/api/admin/templates").then((r) => r.json()),
  });

  const form = useForm<FormData>({
    resolver: zodResolver(schema) as Resolver<FormData>,
    defaultValues: {
      name: "",
      groupId: effectiveGroups[0]?.id ?? "",
      ramMb: Math.min(512, Math.max(128, maxRamMb)),
      cpuCores: 1,
      diskGb: Math.min(8, Math.max(1, maxDiskGb)),
      swapMb: 0,
      osTemplate: "",
      targetUserId: "",
      network: effectiveGroups[0]?.network === "wifi" ? "wifi" : "wired",
    },
  });

  const isSubmitting = form.formState.isSubmitting;

  // Quota warnings for admins — computed from live form values (must be after useForm)
  const watchedRam = form.watch("ramMb");
  const watchedCpu = form.watch("cpuCores");
  const watchedDisk = form.watch("diskGb");
  const watchedSwap = form.watch("swapMb");

  const quotaWarnings = selectedGroup
    ? quotaViolations(
        selectedGroup,
        used,
        { ramMb: watchedRam, cpuCores: watchedCpu, diskGb: watchedDisk, swapMb: watchedSwap },
        true
      )
    : [];

  function handleUserChange(userId: string) {
    setTargetUserId(userId);
    form.setValue("targetUserId", userId);
    // The group list doesn't change when switching target user (admin always sees all groups).
  }

  async function onSubmit(data: FormData) {
    const body: Record<string, unknown> = { ...data };
    if (!body.targetUserId) delete body.targetUserId;
    if (!isAdmin) delete body.network; // users get their group's network

    const res = await fetch("/api/instances", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const err = await res.json();
      toast.error(err.error ?? "Failed to create instance");
      return;
    }

    toast.success("Instance created successfully");
    qc.invalidateQueries({ queryKey: ["instances"] });
    router.push("/instances");
    router.refresh();
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
        {/* Admin: target user selector with search */}
        {adminUsers && (
          <FormField
            control={form.control}
            name="targetUserId"
            render={({ field }) => {
              const selectedUser = adminUsers.find((u) => u.id === field.value);
              const displayLabel = selectedUser
                ? (selectedUser.name
                    ? `${selectedUser.name} — ${selectedUser.email}`
                    : (selectedUser.email ?? selectedUser.id))
                : "Myself (admin)";

              return (
                <FormItem>
                  <FormLabel>On behalf of</FormLabel>
                  <Popover open={userPopoverOpen} onOpenChange={setUserPopoverOpen}>
                    <PopoverTrigger asChild>
                      <FormControl>
                        <Button
                          variant="outline"
                          role="combobox"
                          className={cn(
                            "w-full justify-between font-normal",
                            !field.value && "text-muted-foreground"
                          )}
                        >
                          <span className="truncate">{displayLabel}</span>
                          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                        </Button>
                      </FormControl>
                    </PopoverTrigger>
                    <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
                      <Command>
                        <CommandInput placeholder="Search user..." />
                        <CommandList>
                          <CommandEmpty>No user found.</CommandEmpty>
                          <CommandGroup>
                            <CommandItem
                              value="_self"
                              onSelect={() => {
                                field.onChange("");
                                handleUserChange("");
                                setUserPopoverOpen(false);
                              }}
                            >
                              <Check className={cn("mr-2 h-4 w-4", !field.value ? "opacity-100" : "opacity-0")} />
                              Myself (admin)
                            </CommandItem>
                            {adminUsers.map((u) => {
                              const label = u.name ? `${u.name} — ${u.email}` : (u.email ?? u.id);
                              return (
                                <CommandItem
                                  key={u.id}
                                  value={label}
                                  onSelect={() => {
                                    field.onChange(u.id);
                                    handleUserChange(u.id);
                                    setUserPopoverOpen(false);
                                  }}
                                >
                                  <Check className={cn("mr-2 h-4 w-4", field.value === u.id ? "opacity-100" : "opacity-0")} />
                                  {label}
                                </CommandItem>
                              );
                            })}
                          </CommandGroup>
                        </CommandList>
                      </Command>
                    </PopoverContent>
                  </Popover>
                  <FormMessage />
                </FormItem>
              );
            }}
          />
        )}

        {/* Group selector — always visible for admins, otherwise only when there are multiple choices */}
        {(isAdmin || effectiveGroups.length > 1) && (
          <FormField
            control={form.control}
            name="groupId"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Group</FormLabel>
                <Select
                  onValueChange={(val) => {
                    field.onChange(val);
                    setSelectedGroupId(val);
                    const g = effectiveGroups.find((g) => g.id === val);
                    if (g) {
                      const gLeft = remaining(g, usedIn(g));
                      form.setValue("ramMb", Math.min(512, Math.max(128, gLeft.ramMb)));
                      form.setValue("cpuCores", 1);
                      form.setValue("diskGb", Math.min(8, Math.max(1, gLeft.diskGb)));
                      form.setValue("swapMb", 0);
                      form.setValue("network", g.network === "wifi" ? "wifi" : "wired");
                    }
                  }}
                  value={field.value}
                >
                  <FormControl>
                    <SelectTrigger>
                      <SelectValue placeholder="Select group" />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    {effectiveGroups.map((g) => (
                      <SelectItem key={g.id} value={g.id}>
                        {g.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />
        )}

        {selectedGroup && (
          <p className="text-xs text-muted-foreground -mt-2">
            Budget per student: {selectedGroup.maxRamMb} MB RAM · {selectedGroup.maxCpuCores} CPU ·{" "}
            {selectedGroup.maxDiskGb} GB disk · {selectedGroup.maxInstances}× instances
            {selectedGroup.maxSwapMb > 0 ? ` · ${selectedGroup.maxSwapMb} MB swap` : ""}
            <br />
            Left: {left.ramMb} MB RAM · {left.cpuCores} CPU · {left.diskGb} GB disk ·{" "}
            {Math.max(0, selectedGroup.maxInstances - used.instances)}× instances
          </p>
        )}

        {/* Over budget: admins may override, regular users are refused by the API */}
        {quotaWarnings.length > 0 && (
          <div className="rounded-md border border-yellow-400 bg-yellow-50 dark:bg-yellow-950/20 px-3 py-2 text-sm text-yellow-800 dark:text-yellow-300">
            <p className="flex items-center gap-1.5 font-semibold mb-1">
              <TriangleAlert className="h-4 w-4 shrink-0" />
              {isAdmin ? "Quota override (admin)" : "Over your budget"}
            </p>
            <ul className="list-disc pl-5 space-y-0.5">
              {quotaWarnings.map((w) => <li key={w}>{w}</li>)}
            </ul>
          </div>
        )}

        <FormField
          control={form.control}
          name="name"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Hostname</FormLabel>
              <FormControl>
                <Input placeholder="my-container" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="osTemplate"
          render={({ field }) => (
            <FormItem>
              <FormLabel>OS Template</FormLabel>
              <Select onValueChange={field.onChange} value={field.value}>
                <FormControl>
                  <SelectTrigger>
                    <SelectValue
                      placeholder={
                        isLoadingTemplates ? "Loading..." : "Select template"
                      }
                    />
                  </SelectTrigger>
                </FormControl>
                <SelectContent>
                  {templates.map((t) => (
                    <SelectItem key={t.id} value={t.template}>
                      {t.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FormMessage />
            </FormItem>
          )}
        />

        {isAdmin && wifiAvailable && (
          <FormField
            control={form.control}
            name="network"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Network</FormLabel>
                <Select onValueChange={field.onChange} value={field.value}>
                  <FormControl>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    <SelectItem value="wired">Wired (default)</SelectItem>
                    <SelectItem value="wifi">Campus Wi-Fi (DHCP)</SelectItem>
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <FormField
            control={form.control}
            name="ramMb"
            render={({ field }) => (
              <FormItem>
                <FormLabel>RAM (MB)</FormLabel>
                <FormControl>
                  <Input type="number" min={128} max={isAdmin ? undefined : maxRamMb} {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="cpuCores"
            render={({ field }) => (
              <FormItem>
                <FormLabel>CPU Cores</FormLabel>
                <FormControl>
                  <Input type="number" min={1} max={isAdmin ? undefined : maxCpuCores} {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="diskGb"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Disk (GB)</FormLabel>
                <FormControl>
                  <Input type="number" min={1} max={isAdmin ? undefined : maxDiskGb} {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        {(isAdmin || maxSwapMb > 0) && (
          <FormField
            control={form.control}
            name="swapMb"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Swap (MB)</FormLabel>
                <FormControl>
                  <Input type="number" min={0} max={isAdmin ? undefined : maxSwapMb} {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        )}

        <Button type="submit" disabled={isSubmitting} className="w-full">
          {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {isSubmitting ? "Creating..." : "Create Instance"}
        </Button>
      </form>
    </Form>
  );
}
