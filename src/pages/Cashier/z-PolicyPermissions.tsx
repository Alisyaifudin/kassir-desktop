import { useState } from "react";
import { Either } from "effect";
import { ShieldCheck } from "lucide-react";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog";
import { TextError } from "~/components/TextError";
import { Spinner } from "~/components/Spinner";
import { PolicyPermissionPicker } from "~/components/PolicyPermissionPicker";
import { useMutation } from "~/components/Loader";
import type { Cashier } from "~/services/cashier";
import { isSuperAdminOnly } from "~/lib/permissions";
import { service } from "~/services";

/**
 * Per-account permission editor. Saving manually edited permissions marks the
 * account's policy as `custom` unless the set exactly matches a saved preset.
 */
function editablePermissions(codes: readonly string[]): string[] {
  return codes.filter((code) => !isSuperAdminOnly(code));
}

function sameSet(a: ReadonlySet<string>, b: readonly string[]): boolean {
  return a.size === b.length && b.every((code) => a.has(code));
}

export function PolicyPermissionsDialog({ cashier }: { cashier: Cashier }) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(editablePermissions(cashier.permissions)),
  );
  const { error, pending, mutate } = useMutation((permissions: string[]) =>
    service.cashier.set.permissions(cashier.id, permissions),
  );

  function onOpenChange(next: boolean) {
    if (next) setSelected(new Set(editablePermissions(cashier.permissions)));
    setOpen(next);
  }

  async function handleSave() {
    if (sameSet(selected, editablePermissions(cashier.permissions))) {
      setOpen(false);
      return;
    }
    const result = await mutate([...selected]);
    if (Either.isRight(result)) setOpen(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-9 shrink-0 whitespace-nowrap"
        >
          <ShieldCheck className="size-4" aria-hidden="true" />
          Atur izin ({cashier.permissions.length})
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-2xl">Atur izin {cashier.name}</DialogTitle>
          <DialogDescription>
            Izin disimpan pada akun ini. Jika tidak cocok dengan kebijakan mana pun,
            kebijakan akun menjadi Custom.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <p className="text-xs text-muted-foreground">
            Izin khusus Admin hanya berlaku lewat preset Admin dan tidak bisa dipilih manual.
            Mengubah izin akun Admin di sini akan menggantinya menjadi Custom.
          </p>
          <PolicyPermissionPicker selected={selected} onChange={setSelected} />
          <TextError>{error?.message ?? null}</TextError>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
              disabled={pending}
            >
              Batal
            </Button>
            <Button type="button" onClick={() => void handleSave()} disabled={pending}>
              Simpan izin
              <Spinner when={pending} />
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}
