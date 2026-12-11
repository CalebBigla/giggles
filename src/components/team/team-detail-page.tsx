import { useState } from "react";
import { FEATURES, isEnabled, needsBranchPicker, showBranches } from "@/lib/features";
import { getConfirmedSales } from "@/lib/confirmed-sales";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, Pencil, Power, Trash2 } from "lucide-react";

import { AppShell, RestrictedNotice } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { DataGate, DetailItem, MetricCard, Panel, UserAvatar } from "@/components/shared";
import {
  MemberStatusBadge,
  MemberStatusDialog,
  RoleBadge,
  TeamMemberDialog,
} from "@/components/team/team-dialogs";
import { OnboardingPanel } from "@/components/team/onboarding-panel";
import { TargetProgressBar, TargetStatusBadge } from "@/components/targets/target-shared";
import {
  CircleDollarSign,
  ClipboardCheck,
  PackagePlus,
  Target as TargetIcon,
  Users,
} from "lucide-react";
import { useLiveWorkspace } from "@/hooks/use-live-workspace";
import { useMemberPhotos } from "@/hooks/use-onboardings";
import { useAuth } from "@/contexts/auth-context";
import { getAccessScope, useCurrentUserId } from "@/lib/session";
import { filterSales, monthRange, saleTotal, getSalesRevenue } from "@/lib/calculations";
import {
  formatDate,
  formatDayTime,
  formatMonth,
  formatNaira,
  formatNumber,
  roleLabel,
} from "@/lib/format";
import {
  canEditMember,
  canSwitchOn,
  getLastActivity,
  getManagerTeam,
  getRepPerformance,
  getStorekeeperActivity,
  getTeamMember,
} from "@/lib/team";

export function TeamDetailPage({ userId: memberId }: { userId: string }) {
  const { db, isLoading, error } = useLiveWorkspace({ movements: true });
  const { user: authUser } = useAuth();
  const legacyUserId = useCurrentUserId(); // always called (hooks order must be stable)
  const userId = authUser?.id ?? legacyUserId;
  const scope = getAccessScope(db, userId);
  const [editing, setEditing] = useState(false);
  const [toggling, setToggling] = useState(false);
  const u = getTeamMember(db, scope, memberId);
  const { data: photos = {} } = useMemberPhotos();
  if (isLoading || error)
    return (
      <AppShell title="Team member">
        <DataGate isLoading={isLoading} error={error}>
          {null}
        </DataGate>
      </AppShell>
    );
  if (!u)
    return (
      <AppShell title="Team member">
        <RestrictedNotice message="This team member doesn't exist or isn't part of your team." />
      </AppShell>
    );

  const today = db.tenant.referenceDate;
  const month = today.slice(0, 7);
  const range = monthRange(month, today);
  const branch = db.branches.find((b) => b.id === u.branchId);
  const reportsTo = db.users.find((x) => x.id === u.managerId);
  const last = getLastActivity(db, u.id);
  const editable = canEditMember(scope, u);
  // No role or branch until the owner approves the onboarding.
  const pending = u.status === "pending";

  return (
    <AppShell
      title={u.name}
      subtitle={
        pending
          ? "Waiting for the Owner to confirm"
          : showBranches()
            ? `${roleLabel[u.role]} · ${branch?.name ?? "Unassigned"}`
            : roleLabel[u.role]
      }
      actions={
        editable ? (
          <div className="flex gap-2">
            {(u.status !== "inactive" || canSwitchOn(scope, u)) && (
              <Button
                size="sm"
                variant="secondary"
                className={
                  scope.user.role === "owner" && u.status !== "inactive"
                    ? "border-destructive/40 text-destructive"
                    : undefined
                }
                onClick={() => setToggling(true)}
              >
                {scope.user.role === "owner" && u.status !== "inactive" ? (
                  <Trash2 className="size-4" />
                ) : (
                  <Power className="size-4" />
                )}
                <span className="hidden sm:inline">
                  {u.status === "inactive"
                    ? "Activate"
                    : scope.user.role === "owner"
                      ? "Delete"
                      : "Deactivate"}
                </span>
              </Button>
            )}
            <Button size="sm" onClick={() => setEditing(true)}>
              <Pencil className="size-4" />
              <span className="hidden sm:inline">Edit</span>
            </Button>
          </div>
        ) : undefined
      }
    >
      <Link
        to="/team"
        className="mb-4 inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-3.5" />
        Back to Team
      </Link>
      <Panel title="Profile" className="mb-5">
        <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center">
          <UserAvatar name={u.name} src={photos[u.id]} size="xl" />
          <div className="grid flex-1 grid-cols-2 gap-4 lg:grid-cols-4">
            <DetailItem label="Email">{u.email}</DetailItem>
            <DetailItem label="Role">
              {pending ? "Assigned on approval" : <RoleBadge role={u.role} />}
            </DetailItem>
            {showBranches() && (
              <DetailItem label="Branch">
                {branch ? (
                  <Link
                    to="/branches/$branchId"
                    params={{ branchId: branch.id }}
                    className="hover:text-primary"
                  >
                    {branch.name}
                  </Link>
                ) : (
                  "Unassigned"
                )}
              </DetailItem>
            )}
            <DetailItem label="Account status">
              <MemberStatusBadge status={u.status} />
            </DetailItem>
            <DetailItem label="Joined">{formatDate(u.createdAt.slice(0, 10))}</DetailItem>
            <DetailItem label="Last activity">
              {last ? formatDayTime(last, today) : "No activity yet"}
            </DetailItem>
            {reportsTo && <DetailItem label="Reports to">{reportsTo.name}</DetailItem>}
          </div>
        </div>
      </Panel>
      {isEnabled("onboarding") && <OnboardingPanel member={u} scope={scope} />}
      {!pending && u.role === "sales_rep" && (
        <RepSection
          repId={u.id}
          month={month}
          range={range}
          managerView={scope.user.role === "manager"}
        />
      )}
      {!pending && u.role === "storekeeper" && <StorekeeperSection userId={u.id} />}
      {!pending && u.role === "manager" && (
        <ManagerSection managerId={u.id} month={month} range={range} />
      )}
      <TeamMemberDialog open={editing} onOpenChange={setEditing} scope={scope} member={u} />
      <MemberStatusDialog
        member={toggling ? u : null}
        onClose={() => setToggling(false)}
        actorId={userId}
      />
    </AppShell>
  );
}

function RepSection({
  repId,
  month,
  range,
  managerView,
}: {
  repId: string;
  month: string;
  range: { from: string; to: string };
  managerView: boolean;
}) {
  const { db } = useLiveWorkspace({ movements: true });
  if (managerView) {
    const sales = filterSales(db, { repId, range });
    const supplied = sales.reduce((sum, sale) => sum + saleTotal(sale), 0);
    const confirmed = FEATURES.salesAreConfirmed;
    const revenue = confirmed ? getConfirmedSales(db, { repId, range }) : supplied;
    return (
      <Panel
        title={`Sales activity · ${formatMonth(month)}`}
        subtitle={confirmed ? "Confirmed sales: money the accountant confirmed" : "Completed sales recorded by this representative"}
      >
        <div className="grid grid-cols-2 gap-3 p-5">
          <MetricCard
            icon={CircleDollarSign}
            tone="success"
            label={confirmed ? "Confirmed sales" : "Monthly sales"}
            value={formatNaira(revenue)}
            detail={confirmed ? `${formatNaira(supplied)} supplied` : `${formatNumber(sales.length)} sales`}
          />
        </div>
      </Panel>
    );
  }
  const p = getRepPerformance(db, repId, month, range);
  return (
    <Panel
      title={`Performance · ${formatMonth(month)}`}
      subtitle={
        FEATURES.salesAreConfirmed
          ? "Achievement counts confirmed sales: money the accountant confirmed"
          : "Achievement is calculated from recorded sales"
      }
      action={
        p.target ? (
          <Button variant="secondary" size="sm" asChild>
            <Link to="/targets/$targetId" params={{ targetId: p.target.id }}>
              View target
            </Link>
          </Button>
        ) : undefined
      }
    >
      <div className="grid grid-cols-2 gap-3 p-5 xl:grid-cols-3">
        <MetricCard
          icon={TargetIcon}
          tone="brand"
          label="Monthly target"
          value={p.progress ? formatNaira(p.progress.amount) : "Not set"}
        />
        <MetricCard
          icon={CircleDollarSign}
          tone="success"
          label={FEATURES.salesAreConfirmed ? "Confirmed sales" : "Monthly sales"}
          value={formatNaira(p.revenue)}
          detail={
            FEATURES.salesAreConfirmed
              ? `${formatNaira(p.supplied)} supplied`
              : `${formatNumber(p.salesCount)} sales`
          }
        />
        <div className="col-span-2 rounded-lg border border-border bg-card p-4 shadow-panel xl:col-span-1">
          <p className="text-xs text-muted-foreground">Target progress</p>
          {p.progress ? (
            <>
              <div className="mt-3">
                <TargetProgressBar p={p.progress} />
              </div>
              <div className="mt-3">
                <TargetStatusBadge status={p.progress.status} />
              </div>
            </>
          ) : (
            <p className="mt-3 text-sm font-semibold">No target for this month</p>
          )}
        </div>
      </div>
    </Panel>
  );
}

function StorekeeperSection({ userId }: { userId: string }) {
  const { db } = useLiveWorkspace({ movements: true });
  const a = getStorekeeperActivity(db, userId);
  return (
    <Panel title="Stock activity" subtitle="From inventory movements and processed requests">
      <div className="grid grid-cols-2 gap-3 p-5 xl:grid-cols-3">
        <MetricCard
          icon={PackagePlus}
          tone="brand"
          label="Stock movements"
          value={formatNumber(a.movements)}
          detail={`${formatNumber(a.unitsAdded)} units added`}
        />
        <MetricCard
          icon={ClipboardCheck}
          tone="success"
          label="Requests processed"
          value={formatNumber(a.requestsProcessed)}
          detail={`${a.fulfilled} issued · ${a.rejected} rejected`}
        />
      </div>
    </Panel>
  );
}

function ManagerSection({
  managerId,
  month,
  range,
}: {
  managerId: string;
  month: string;
  range: { from: string; to: string };
}) {
  const { db } = useLiveWorkspace({ movements: true });
  const manager = db.users.find((x) => x.id === managerId)!;
  const team = getManagerTeam(db, manager);
  const revenue = team
    .filter((member) => member.role === "sales_rep")
    .reduce(
      (sum, member) =>
        sum +
        (FEATURES.salesAreConfirmed
          ? getConfirmedSales(db, { repId: member.id, range })
          : getSalesRevenue(db, { repId: member.id, range })),
      0,
    );
  return (
    <Panel title={`Team summary · ${formatMonth(month)}`}>
      <div className="grid grid-cols-2 gap-3 p-5 xl:grid-cols-3">
        <MetricCard
          icon={Users}
          tone="brand"
          label="Team size"
          value={String(team.length)}
          detail={`${team.filter((x) => x.role === "sales_rep").length} reps · ${team.filter((x) => x.role === "storekeeper").length} storekeepers`}
        />
        <MetricCard
          icon={CircleDollarSign}
          tone="success"
          label={
            FEATURES.salesAreConfirmed
              ? showBranches()
                ? "Branch confirmed sales this month"
                : "Confirmed sales this month"
              : showBranches()
                ? "Branch sales this month"
                : "Sales this month"
          }
          value={formatNaira(revenue)}
        />
      </div>
    </Panel>
  );
}
