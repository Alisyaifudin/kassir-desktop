import { Input } from "~/components/ui/input";
import { TextError } from "~/components/TextError";
import { DeleteBtn } from "./z-DeleteBtn";
import { Spinner } from "~/components/Spinner";
import { memo } from "react";
import type { Cashier } from "~/services/cashier";
import { SelectPolicy } from "./z-SelectPolicy";
import { PolicyPermissionsDialog } from "./z-PolicyPermissions";
import { useRename } from "./use-rename";
import { useUser } from "~/hooks/use-user";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";

function Avatar({ name }: { name: string }) {
  const initial = name.trim().charAt(0).toUpperCase() || "?";
  return (
    <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
      {initial}
    </span>
  );
}

export const Item = memo(function Item({ cashier }: { cashier: Cashier }) {
  const user = useUser();
  const { error, handleSubmit, loading, dirty, name } = useRename(cashier.id, cashier.name);

  // Your own row is read-only: renaming, changing policy or deleting it from
  // here would lock you out of this page.
  if (user.id === cashier.id) {
    return (
      <li className="flex items-center gap-3 py-4 first:pt-0 last:pb-0">
        <Avatar name={cashier.name} />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p className="break-words text-base font-medium text-foreground">{cashier.name}</p>
          <p className="text-sm text-muted-foreground">Akun Anda</p>
        </div>
        <Badge variant="secondary">{cashier.policyName}</Badge>
      </li>
    );
  }

  return (
    <li className="py-4 first:pt-0 last:pb-0">
      <div className="flex items-start gap-3">
        <Avatar name={cashier.name} />
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSubmit();
          }}
          className="flex min-w-0 flex-1 flex-col gap-3"
        >
          <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(280px,360px)_auto] md:items-start">
            <label className="flex min-w-0 flex-col gap-1.5">
              <span className="text-sm font-medium">Nama</span>
              <Input
                type="text"
                disabled={loading}
                value={name.value}
                onChange={(e) => name.setName(e.currentTarget.value)}
                name="name"
                aria-label={`Nama ${cashier.name}`}
                aria-autocomplete="list"
              />
            </label>
            <div className="flex min-w-0 flex-col gap-1.5">
              <span className="text-sm font-medium">Kebijakan & izin</span>
              <div className="flex min-w-0 items-center gap-2">
                <div className="min-w-0 flex-1">
                  <SelectPolicy cashier={cashier} />
                </div>
                <PolicyPermissionsDialog cashier={cashier} />
              </div>
            </div>
            <div className="flex items-center gap-1 md:pt-6 md:justify-end">
              {loading ? (
                <Spinner when />
              ) : dirty ? (
                <Button type="submit" size="sm" className="h-9" disabled={loading}>
                  Simpan
                </Button>
              ) : null}
              <DeleteBtn name={cashier.name} id={cashier.id} />
            </div>
          </div>
          <TextError>{error}</TextError>
        </form>
      </div>
    </li>
  );
});
