import { memo, useState } from "react";
import { Plus, UserPlus } from "lucide-react";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog";
import { Button } from "~/components/ui/button";
import { TextError } from "~/components/TextError";
import { Input } from "~/components/ui/input";
import { Spinner } from "~/components/Spinner";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "~/components/ui/select";
import { PolicyPermissionPicker } from "~/components/PolicyPermissionPicker";
import { PolicySummary } from "~/components/PolicySummary";
import { useStream } from "~/components/Loader";
import { CUSTOM_POLICY_ID, USER_POLICY_ID } from "~/lib/permissions";
import { service } from "~/services";
import { useNewCashier } from "./use-new-cashier";

export const NewCashier = memo(function NewCashier() {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [policyId, setPolicyId] = useState<string>(USER_POLICY_ID);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const { create, error, pending } = useNewCashier(() => setOpen(false));
  const policiesRes = useStream(service.policy.get.changes);
  const policies = policiesRes.type === "success" ? policiesRes.data : [];

  const custom = policyId === CUSTOM_POLICY_ID;
  const selectedPolicy = policies.find((policy) => policy.id === policyId) ?? null;
  const ready =
    name.trim() !== "" &&
    (custom ? selected.size > 0 : policyId !== "" && selectedPolicy !== null);

  function reset() {
    setName("");
    setPolicyId(USER_POLICY_ID);
    setSelected(new Set());
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!ready || pending) return;
    const ok = await create({
      name: name.trim(),
      policyId: custom ? CUSTOM_POLICY_ID : policyId,
      ...(custom ? { permissions: [...selected] } : {}),
    });
    if (ok) reset();
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) reset();
      }}
    >
      <Button asChild>
        <DialogTrigger>
          Tambah Kasir
          <Plus className="size-5" aria-hidden="true" />
        </DialogTrigger>
      </Button>
      <DialogContent className="max-h-[90dvh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <UserPlus className="size-5" />
            </span>
            <div className="flex min-w-0 flex-col gap-1">
              <DialogTitle className="text-2xl">Tambah Kasir</DialogTitle>
              <DialogDescription>
                Kasir baru yang bisa dipilih saat login. Izin akses mengikuti kebijakan yang dipilih.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <label className="flex min-w-0 flex-col gap-1.5">
            <span className="text-sm font-medium">Nama</span>
            <Input
              required
              disabled={pending}
              id="input-name"
              name="name"
              placeholder="mis. Syarifah"
              value={name}
              onChange={(e) => setName(e.currentTarget.value)}
              aria-autocomplete="list"
            />
          </label>

          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">Kebijakan</span>
            <Select value={policyId} onValueChange={setPolicyId} disabled={pending}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Pilih kebijakan" />
              </SelectTrigger>
              <SelectContent position="item-aligned">
                {policies.map((policy) => (
                  <SelectItem key={policy.id} value={policy.id}>
                    {policy.name}
                  </SelectItem>
                ))}
                <SelectItem value={CUSTOM_POLICY_ID}>Custom — pilih izin sendiri</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Kebijakan adalah preset izin; mengubahnya berlaku untuk semua pemegangnya.
            </p>
          </div>

          {custom ? (
            <div className="flex flex-col gap-3 rounded-xl border p-3">
              <p className="text-xs text-muted-foreground">
                Pilih izin untuk akun ini. Karena izinnya diatur manual dan tidak
                mengikuti preset, kebijakan akun ditandai Custom.
              </p>
              <div className="max-h-80 overflow-y-auto pr-1">
                <PolicyPermissionPicker selected={selected} onChange={setSelected} />
              </div>
            </div>
          ) : selectedPolicy === null ? (
            <p className="text-xs text-muted-foreground">Memuat kebijakan…</p>
          ) : (
            <PolicySummary policy={selectedPolicy} />
          )}

          <TextError>{error}</TextError>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button type="button" asChild variant="outline">
              <DialogClose type="button">Batal</DialogClose>
            </Button>
            <Button type="submit" disabled={pending || !ready}>
              Tambahkan
              <Spinner when={pending} />
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
});
