import { TextError } from "~/components/TextError";
import { Input } from "~/components/ui/input";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { DeleteBtn } from "./z-DeleteBtn";
import { Spinner } from "~/components/Spinner";
import { memo } from "react";
import { Banknote, CreditCard, QrCode, Send, Star } from "lucide-react";
import equal from "fast-deep-equal";
import { METHOD_NAMES, type MethodKind } from "~/lib/constants";
import { cn } from "~/lib/utils";
import { DefaultMethod } from "./z-DefaultMethod";
import { useRename } from "./use-rename";
import type { NamedMethod } from "./util-method";

const ICONS: Record<MethodKind, typeof Banknote> = {
  cash: Banknote,
  transfer: Send,
  debit: CreditCard,
  qris: QrCode,
};

export const Item = memo(function Item({
  method,
  defVal,
}: {
  method: NamedMethod;
  defVal?: string;
}) {
  const { handleSubmit, error, loading, dirty, internal, publicName } = useRename(
    method.id,
    method.internalName,
    method.publicName,
  );
  const Icon = ICONS[method.kind];
  const isDefault = method.id === defVal;
  const internalId = `method-internal-${method.id}`;
  const publicId = `method-public-${method.id}`;

  return (
    <li
      className={cn(
        "flex flex-col gap-3 rounded-xl border bg-card p-4 transition-colors",
        isDefault
          ? "border-primary/30 shadow-sm"
          : "border-border hover:border-primary/20",
      )}
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
              <Icon className="size-5" />
            </span>
            <Badge variant="outline" className="font-medium">
              {METHOD_NAMES[method.kind]}
            </Badge>
            {isDefault ? (
              <Badge variant="secondary">
                <Star className="size-3.5 fill-current" />
                Bawaan
              </Badge>
            ) : null}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {dirty ? (
              <Button type="submit" size="sm" disabled={loading} className="h-9">
                Simpan
                <Spinner when={loading} className="size-4" />
              </Button>
            ) : loading ? (
              <Spinner when className="size-4 text-muted-foreground" />
            ) : null}
            <DefaultMethod
              kind={method.kind}
              id={method.id}
              defVal={defVal}
              label={method.internalName}
            />
            <DeleteBtn name={method.internalName} id={method.id} />
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <label htmlFor={internalId} className="flex min-w-0 flex-col gap-1.5">
            <span className="flex items-baseline justify-between gap-2">
              <span className="text-sm font-medium">Nama internal</span>
              <span className="text-xs text-muted-foreground">Kasir & struk</span>
            </span>
            <Input
              id={internalId}
              name="internalName"
              value={internal.value}
              onChange={(e) => internal.set(e.currentTarget.value)}
              placeholder="mis. BNI"
            />
          </label>
          <label htmlFor={publicId} className="flex min-w-0 flex-col gap-1.5">
            <span className="flex items-baseline justify-between gap-2">
              <span className="text-sm font-medium">Nama publik</span>
              <span className="text-xs text-muted-foreground">Untuk pelanggan</span>
            </span>
            <Input
              id={publicId}
              name="publicName"
              value={publicName.value}
              onChange={(e) => publicName.set(e.currentTarget.value)}
              placeholder="mis. BNI"
            />
          </label>
        </div>
        <TextError>{error}</TextError>
      </form>
    </li>
  );
}, equal);
