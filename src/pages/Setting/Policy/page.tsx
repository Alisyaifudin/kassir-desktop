import { useState } from "react";
import { Copy, Plus, Trash2 } from "lucide-react";
import { Effect, Either } from "effect";
import { Loader, useMutation, useStream } from "~/components/Loader";
import { Spinner } from "~/components/Spinner";
import { TextError } from "~/components/TextError";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Skeleton } from "~/components/ui/skeleton";
import type { Policy } from "~/services/policy";
import { service } from "~/services";
import { PageHeader } from "../z-PageHeader";
import { Panel } from "../z-Panel";
import { navItemOf } from "../util-nav";
import { PolicyPermissionPicker } from "~/components/PolicyPermissionPicker";

const item = navItemOf("/setting/policies");

export default function Page() {
  return (
    <div className="flex w-full flex-col gap-6 px-6 py-6">
      <PageHeader title={item.label} description={item.description} />
      <PoliciesPanel />
    </div>
  );
}

function PoliciesPanel() {
  const res = useStream(service.policy.get.changes);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Policy | null>(null);
  const [deleting, setDeleting] = useState<Policy | null>(null);
  const [error, setError] = useState<string | null>(null);
  const duplicate = useMutation(service.policy.duplicate);
  const remove = useMutation(service.policy.delete.byId);

  async function handleDuplicate(policy: Policy) {
    setError(null);
    const result = await duplicate.mutate(policy.id);
    if (Either.isLeft(result)) setError(result.left.message);
  }

  async function handleDelete(policy: Policy) {
    setError(null);
    const result = await remove.mutate(policy.id);
    if (Either.isLeft(result)) {
      setError(result.left.message);
      return;
    }
    setDeleting(null);
  }

  return (
    <Panel
      title="Kebijakan"
      action={
        <Button
          type="button"
          size="sm"
          onClick={() => {
            setEditing(null);
            setCreating(true);
            setError(null);
          }}
        >
          <Plus aria-hidden="true" className="size-4" />
          Kebijakan baru
        </Button>
      }
    >
      <p className="text-sm text-muted-foreground">
        Satu kebijakan adalah satu set izin. Setiap akun kasir memakai tepat satu
        kebijakan; mengubahnya berlaku untuk semua pemegangnya.
      </p>

      {error === null ? null : (
        <p
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {error}
        </p>
      )}

      {deleting === null ? null : (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-destructive">
          <p className="text-sm">
            Hapus kebijakan <strong>{deleting.name}</strong>? Tindakan ini tidak bisa
            dibatalkan.
          </p>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setDeleting(null)}
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={remove.pending}
              onClick={() => void handleDelete(deleting)}
            >
              <Trash2 aria-hidden="true" className="size-4" />
              Hapus
            </Button>
          </div>
        </div>
      )}

      {creating ? (
        <PolicyForm
          key="new"
          onCancel={() => setCreating(false)}
          onSaved={() => setCreating(false)}
        />
      ) : null}

      {editing === null ? null : (
        <PolicyForm
          key={editing.id}
          policy={editing}
          onCancel={() => setEditing(null)}
          onSaved={() => setEditing(null)}
        />
      )}

      <Loader res={res} fallback={<LoadingList />}>
        {({ data: policies }) => (
          <div className="grid gap-3 lg:grid-cols-2">
            {policies.map((policy) => (
              <article key={policy.id} className="flex flex-col gap-3 rounded-xl border p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="flex flex-wrap items-center gap-2 text-base font-semibold">
                      {policy.name}
                      {policy.system ? <Badge variant="secondary">Bawaan</Badge> : null}
                    </h3>
                    {policy.description === "" ? null : (
                      <p className="mt-1 text-sm text-muted-foreground">{policy.description}</p>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Duplikat ${policy.name}`}
                      title="Duplikat"
                      disabled={duplicate.pending}
                      onClick={() => void handleDuplicate(policy)}
                    >
                      <Copy aria-hidden="true" className="size-4" />
                    </Button>
                    {policy.system ? null : (
                      <>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setCreating(false);
                            setDeleting(null);
                            setEditing(policy);
                          }}
                        >
                          Ubah
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Hapus ${policy.name}`}
                          disabled={policy.userCount > 0 || remove.pending}
                          title={
                            policy.userCount > 0
                              ? `${policy.userCount} pengguna masih memakainya`
                              : "Hapus"
                          }
                          onClick={() => {
                            setCreating(false);
                            setEditing(null);
                            setDeleting(policy);
                          }}
                        >
                          <Trash2 aria-hidden="true" className="size-4" />
                        </Button>
                      </>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                  <span>{policy.permissions.length} izin</span>
                  <span>{policy.userCount} pengguna</span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {policy.permissions.slice(0, 6).map((code) => (
                    <span
                      key={code}
                      className="rounded-sm bg-secondary px-1.5 py-0.5 font-mono text-xs text-secondary-foreground"
                    >
                      {code}
                    </span>
                  ))}
                  {policy.permissions.length > 6 ? (
                    <span className="text-xs text-muted-foreground">
                      +{policy.permissions.length - 6}
                    </span>
                  ) : null}
                </div>
              </article>
            ))}
          </div>
        )}
      </Loader>
    </Panel>
  );
}

function PolicyForm({
  policy,
  onCancel,
  onSaved,
}: {
  policy?: Policy;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(policy?.name ?? "");
  const [description, setDescription] = useState(policy?.description ?? "");
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(policy?.permissions ?? []),
  );
  const [error, setError] = useState<string | null>(null);
  const create = useMutation(service.policy.add);
  const update = useMutation((input: { id: string; data: Parameters<typeof service.policy.set.info>[1] }) =>
    service.policy.set.info(input.id, input.data),
  );
  const pending = create.pending || update.pending;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    const permissions = [...selected];
    if (policy === undefined) {
      const result = await create.mutate({ name, description, permissions });
      if (Either.isLeft(result)) {
        setError(result.left.message);
        return;
      }
    } else {
      const result = await update.mutate({
        id: policy.id,
        data: { name, description, permissions },
      });
      if (Either.isLeft(result)) {
        setError(result.left.message);
        return;
      }
      // Editing a policy propagates its codes to holder accounts; refresh the
      // cashier list so the rows show the new permission counts immediately.
      await Effect.runPromise(service.cashier.get.refresh()).catch(() => {});
    }
    onSaved();
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4 rounded-xl border bg-muted/20 p-4">
      <h2 className="text-base font-semibold">
        {policy === undefined ? "Kebijakan baru" : `Ubah ${policy.name}`}
      </h2>
      <div className="grid gap-3 md:grid-cols-2">
        <label className="flex min-w-0 flex-col gap-1.5">
          <span className="text-sm font-medium">Nama</span>
          <Input
            value={name}
            onChange={(event) => setName(event.currentTarget.value)}
            maxLength={64}
            placeholder="mis. Kasir pagi"
            disabled={pending}
          />
        </label>
        <label className="flex min-w-0 flex-col gap-1.5">
          <span className="text-sm font-medium">Deskripsi</span>
          <Input
            value={description}
            onChange={(event) => setDescription(event.currentTarget.value)}
            maxLength={240}
            placeholder="Apa yang boleh dilakukan pemegangnya"
            disabled={pending}
          />
        </label>
      </div>

      <PolicyPermissionPicker selected={selected} onChange={setSelected} />

      <TextError>{error}</TextError>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel} disabled={pending}>
          Batal
        </Button>
        <Button type="submit" size="sm" disabled={pending || name.trim() === ""}>
          {pending ? "Menyimpan…" : policy === undefined ? "Buat kebijakan" : "Simpan"}
          <Spinner when={pending} />
        </Button>
      </div>
    </form>
  );
}

function LoadingList() {
  return (
    <div className="grid gap-3 lg:grid-cols-2" aria-busy="true" aria-label="Memuat kebijakan">
      {Array.from({ length: 4 }).map((_, index) => (
        <div key={index} className="flex flex-col gap-3 rounded-xl border p-4">
          <Skeleton className="h-5 w-32 rounded" />
          <Skeleton className="h-4 w-full rounded" />
          <Skeleton className="h-4 w-24 rounded" />
        </div>
      ))}
    </div>
  );
}
