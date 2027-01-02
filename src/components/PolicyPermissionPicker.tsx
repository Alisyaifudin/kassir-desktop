import { useMemo } from "react";
import { Check } from "lucide-react";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import {
  PERMISSIONS,
  PERMISSION_BY_CODE,
  PERMISSION_GROUPS,
  type PermissionDef,
} from "~/lib/permissions";

/**
 * The permission checkbox tree for the policy editor.
 *
 * Dependencies are added as a box is ticked and removed with it when unticked,
 * so the selection cannot describe a write it cannot display. Admin-only codes
 * are listed but disabled — the service validates the same rules again.
 */
export function PolicyPermissionPicker({
  selected,
  onChange,
}: {
  selected: ReadonlySet<string>;
  onChange: (next: Set<string>) => void;
}) {
  const byCode = useMemo(
    () => new Map(PERMISSIONS.map((entry) => [entry.code, entry])),
    [],
  );

  function addWithDependencies(code: string, next: Set<string>) {
    if (next.has(code)) return;
    const def = byCode.get(code);
    if (def === undefined || def.superAdminOnly === true) return;
    next.add(code);
    for (const dependency of def.dependsOn) addWithDependencies(dependency, next);
  }

  function removeWithDependents(code: string, next: Set<string>) {
    next.delete(code);
    for (const entry of PERMISSIONS) {
      if (entry.dependsOn.includes(code) && next.has(entry.code)) {
        removeWithDependents(entry.code, next);
      }
    }
  }

  function toggle(code: string) {
    const next = new Set(selected);
    if (next.has(code)) removeWithDependents(code, next);
    else addWithDependencies(code, next);
    onChange(next);
  }

  function toggleGroup(defs: readonly PermissionDef[]) {
    const next = new Set(selected);
    const active = defs.filter((def) => def.superAdminOnly !== true);
    const all = active.every((def) => next.has(def.code));
    for (const def of active) {
      if (all) removeWithDependents(def.code, next);
      else addWithDependencies(def.code, next);
    }
    onChange(next);
  }

  return (
    <div className="flex flex-col gap-4">
      {PERMISSION_GROUPS.map((group) => {
        const defs = PERMISSIONS.filter((entry) => entry.group === group.id);
        const active = defs.filter((entry) => entry.superAdminOnly !== true);
        const count = active.filter((entry) => selected.has(entry.code)).length;
        return (
          <section key={group.id} className="overflow-hidden rounded-xl border bg-card">
            <header className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/40 px-3 py-2">
              <div className="min-w-0">
                <h3 className="text-sm font-semibold">{group.label}</h3>
                <p className="text-xs text-muted-foreground">{group.description}</p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs tabular-nums text-muted-foreground">
                  {count}/{active.length}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => toggleGroup(defs)}
                >
                  {count === active.length ? "Kosongkan" : "Pilih semua"}
                </Button>
              </div>
            </header>
            <ul className="divide-y">
              {defs.map((def) => {
                const checked = selected.has(def.code);
                const label = PERMISSION_BY_CODE.get(def.code)?.label ?? def.code;
                return (
                  <li key={def.code} className="flex items-start gap-3 px-3 py-2">
                    <Checkbox
                      id={`perm-${def.code}`}
                      className="mt-1"
                      checked={checked}
                      disabled={def.superAdminOnly === true}
                      onCheckedChange={() => toggle(def.code)}
                    />
                    <label htmlFor={`perm-${def.code}`} className="min-w-0 flex-1 cursor-pointer">
                      <span className="flex flex-wrap items-center gap-2 text-sm">
                        {label}
                        {def.superAdminOnly === true ? (
                          <Badge variant="secondary">Admin</Badge>
                        ) : null}
                        <span className="font-mono text-xs text-muted-foreground">{def.code}</span>
                      </span>
                      <span className="mt-0.5 block text-xs text-muted-foreground">
                        {def.description}
                      </span>
                    </label>
                    {checked ? (
                      <Check aria-hidden="true" className="mt-0.5 size-4 text-primary" />
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
