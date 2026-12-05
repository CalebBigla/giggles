import { useServerFn } from "@tanstack/react-start";
import { useNavigate } from "@tanstack/react-router";
import { useIsMutating, useMutation, useQuery } from "@tanstack/react-query";
import { ChevronDown, LoaderCircle, UserRoundCog } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useAuth } from "@/contexts/auth-context";
import { supabase } from "@/lib/supabase";
import { supabase as cloudAuth } from "@/integrations/supabase/client";
import { isEnabled } from "@/lib/features";
import { getDemoSwitchStatus, switchDemoAccount } from "@/lib/demo-switch.functions";

const mutationKey = ["demo-account-switch"];
function useDemoSwitch() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const statusFn = useServerFn(getDemoSwitchStatus);
  const switchFn = useServerFn(switchDemoAccount);
  const status = useQuery({
    queryKey: ["demo-switch-status", user?.id], enabled: !!user,
    queryFn: () => statusFn(), staleTime: 0, retry: false,
  });
  const pending = useIsMutating({ mutationKey }) > 0;
  const mutation = useMutation({
    mutationKey,
    mutationFn: async (email: string) => {
      const result = await switchFn({ data: email });
      if (!result.ok) throw new Error(result.error);
      // Both existing clients must receive the same real identity (business reads and server bearer attachment).
      const applied = await supabase.auth.setSession(result.session);
      if (applied.error) throw new Error("Could not open the testing session");
      const attached = await cloudAuth.auth.setSession(result.session);
      if (attached.error) throw new Error("Could not open the testing session");
      // AuthProvider clears the old identity's queries and loads the real profile.
      // Stay within app navigation so a hard reload cannot abort new-profile reads.
      await navigate({ to: "/", search: {}, replace: true });
    },
    onError: (error) => toast.error(error.message),
  });
  return { status: status.data, pending, switchTo: (email: string) => mutation.mutate(email), email: user?.email };
}

export function DemoAccountMenu() {
  return isEnabled("demoRoleSwitcher") ? <EnabledDemoAccountMenu /> : null;
}
function EnabledDemoAccountMenu() {
  const { status, pending, switchTo, email } = useDemoSwitch();
  if (!status?.canSwitch) return null;
  return <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <Button variant="outline" className="min-h-10 gap-2 px-2 sm:px-3" disabled={pending} aria-label="View as">
        {pending ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <UserRoundCog className="size-4" aria-hidden />}
        <span className="hidden sm:inline">View as</span><ChevronDown className="hidden size-3 sm:block" aria-hidden />
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end">
      {status.accounts.map((account) => <DropdownMenuItem key={account.email} className="min-h-12" disabled={pending || account.email === email} onSelect={() => switchTo(account.email)}>{account.label}</DropdownMenuItem>)}
    </DropdownMenuContent>
  </DropdownMenu>;
}

export function DemoAccountBanner() {
  return isEnabled("demoRoleSwitcher") ? <EnabledDemoAccountBanner /> : null;
}
function EnabledDemoAccountBanner() {
  const { status, pending, switchTo } = useDemoSwitch();
  if (!status?.canSwitch || !status.testing) return null;
  return <div role="status" className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted px-3 py-2 text-sm">
    <span className="min-w-0 font-semibold">Testing as {status.currentLabel}</span>
    <Button variant="outline" className="min-h-12" disabled={pending} onClick={() => switchTo(status.ownerEmail)}>
      {pending && <LoaderCircle className="size-4 animate-spin" aria-hidden />}Switch back to owner
    </Button>
  </div>;
}