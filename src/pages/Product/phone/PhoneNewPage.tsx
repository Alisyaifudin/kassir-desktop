import { useState } from "react";
import { Effect } from "effect";
import { useBack, useNavigate } from "~/services/route/react";
import Redirect from "~/components/Redirect";
import { useMutation } from "~/components/Loader";
import { TextError } from "~/components/TextError";
import { Spinner } from "~/components/Spinner";
import { Button } from "~/components/ui/button";
import { useUser } from "~/hooks/use-user";
import { service } from "~/services";
import { useLocation } from "~/services/route/react";
import { phoneSlot, usePhoneScroll } from "~/phone/ui/use-phone-scroll";
import type { ProductInput } from "~/services/product";
import { categoryMessage } from "~/pages/Category/util-category";
import { useProductForm } from "../Form/useProductForm";
import { PhoneProductFields } from "./PhoneFormFields";

export function PhoneNewProductPage() {
  const role = useUser().role;
  const navigate = useNavigate();
  const back = useBack("/products");
  const { pending, mutate } = useMutation(service.product.add);
  const form = useProductForm();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [duplicateCode, setDuplicateCode] = useState<string | null>(null);
  const [categoryError, setCategoryError] = useState<string | null>(null);
  const { pathname, search } = useLocation();
  const scrollRef = usePhoneScroll(phoneSlot(pathname, search, "product-new"));

  if (role !== "admin") return <Redirect to="/products" />;

  const locked = pending || busy;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = form.buildInput();
    if (input === null) return;

    const names = form.draft.newCategories;
    let next: ProductInput = input;
    if (names.length > 0) {
      setBusy(true);
      setCategoryError(null);
      const created = await Effect.runPromise(
        Effect.all(
          names.map((name) => service.category.add({ name })),
          { concurrency: 1 },
        ).pipe(Effect.either),
      );
      setBusy(false);
      if (created._tag === "Left") {
        setCategoryError(categoryMessage(created.left) ?? "Kategori gagal disimpan.");
        return;
      }
      next = { ...input, categoryIds: [...(input.categoryIds ?? []), ...created.right] };
    }

    setBusy(true);
    setError(null);
    setDuplicateCode(null);
    const result = await mutate(next);
    setBusy(false);
    if (result._tag === "Right") {
      navigate(`/products/${result.right}`, { behavior: "replace" });
      return;
    }
    if (result.left._tag === "ProductDuplicateCode") setDuplicateCode(result.left.value);
    else setError(result.left.message);
  }

  return (
    <main className="flex h-full min-h-0 flex-col overflow-hidden">
      <form onSubmit={handleSubmit} className="flex h-full min-h-0 flex-col overflow-hidden">
        <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
          <PhoneProductFields form={form} disabled={locked} />
          <div className="flex flex-col gap-1 px-3 py-3">
            {error === null ? null : <TextError>{error}</TextError>}
            {categoryError === null ? null : <TextError>{categoryError}</TextError>}
            {duplicateCode === null ? null : (
              <TextError>{`Kode "${duplicateCode}" sudah dipakai produk lain.`}</TextError>
            )}
          </div>
        </div>
        <div className="flex shrink-0 gap-2 border-t border-border bg-background px-4 py-3">
          <Button
            type="button"
            variant="outline"
            className="min-h-11 flex-1 rounded-none border border-border shadow-none"
            disabled={locked}
            onClick={back}
          >
            Batal
          </Button>
          <Button
            type="submit"
            className="min-h-11 flex-[2] rounded-none border border-foreground bg-foreground text-background shadow-none hover:bg-foreground/90"
            disabled={locked}
          >
            Simpan
            <Spinner when={locked} />
          </Button>
        </div>
      </form>
    </main>
  );
}
