import { Badge } from "~/components/ui/badge";
import {
  PERMISSION_BY_CODE,
  PERMISSION_GROUPS,
  type PermissionDef,
} from "~/lib/permissions";

type SummaryPolicy = {
  name: string;
  description: string;
  system?: boolean;
  permissions: readonly string[];
};

/** A read-only view of what a policy grants, grouped like the policy editor. */
export function PolicySummary({ policy }: { policy: SummaryPolicy }) {
  const groups = PERMISSION_GROUPS.map((group) => {
    const defs = policy.permissions
      .map((code) => PERMISSION_BY_CODE.get(code))
      .filter(
        (def): def is PermissionDef =>
          def !== undefined && def.group === group.id && def.superAdminOnly !== true,
      );
    return { group, defs };
  }).filter((entry) => entry.defs.length > 0);
  const adminOnly = policy.permissions.filter(
    (code) => PERMISSION_BY_CODE.get(code)?.superAdminOnly === true,
  ).length;

  return (
    <section className="flex flex-col gap-2 rounded-xl border bg-muted/30 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-semibold">{policy.name}</h3>
        {policy.system === true ? <Badge variant="secondary">Bawaan</Badge> : null}
        <span className="ml-auto text-xs text-muted-foreground">
          {policy.permissions.length} izin
          {adminOnly > 0 ? " (termasuk izin Admin)" : ""}
        </span>
      </div>
      {policy.description === "" ? null : (
        <p className="text-xs text-muted-foreground">{policy.description}</p>
      )}
      {groups.length === 0 ? (
        <p className="text-xs text-muted-foreground">Tanpa izin — hanya dapat mengubah profil sendiri.</p>
      ) : (
        <div className="max-h-44 space-y-2 overflow-y-auto pr-1">
          {groups.map(({ group, defs }) => (
            <div key={group.id} className="flex flex-col gap-1">
              <h4 className="text-xs font-medium">
                {group.label} <span className="text-muted-foreground">({defs.length})</span>
              </h4>
              <div className="flex flex-wrap gap-1">
                {defs.map((def) => (
                  <span
                    key={def.code}
                    className="rounded-sm bg-secondary px-1.5 py-0.5 text-xs text-secondary-foreground"
                    title={def.description}
                  >
                    {def.label}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
