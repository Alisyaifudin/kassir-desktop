import { Either } from "effect";
import { useState } from "react";
import { useMutation } from "~/components/Loader";
import { service } from "~/services";

/**
 * The inline editor on one method row. Both names are local until submit, so
 * typing never writes until the cashier confirms; the write updates the ref, so
 * the row — and anything else listing methods — re-renders from one source.
 *
 * An empty public name falls back to the internal one, keeping the two names in
 * step when the operator only fills the field they care about.
 */
export function useRename(
  id: string,
  internalName: string,
  publicName: string | null,
) {
  const fallbackPublic = publicName ?? internalName;
  const [internal, setInternal] = useState(internalName);
  const [publicInput, setPublicInput] = useState(fallbackPublic);
  const [invalid, setInvalid] = useState<null | string>(null);
  const { pending, error, mutate } = useMutation(
    (next: { internalName: string; publicName: string }) =>
      service.method.set.names(id, next.internalName, next.publicName),
  );

  const nextInternal = internal.trim();
  const nextPublic = publicInput.trim() || nextInternal;
  const dirty =
    nextInternal !== internalName.trim() || nextPublic !== fallbackPublic.trim();

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    // The base rows carry null names; this guards the named ones the page shows.
    if (nextInternal === "") {
      setInvalid("Nama internal harus diisi");
      return;
    }
    setInvalid(null);
    if (!dirty) return;
    const result = await mutate({ internalName: nextInternal, publicName: nextPublic });
    if (Either.isRight(result)) {
      setInternal(nextInternal);
      setPublicInput(nextPublic);
    }
  }

  return {
    error: invalid ?? error?.message ?? null,
    loading: pending,
    dirty,
    handleSubmit,
    internal: { value: internal, set: setInternal },
    publicName: { value: publicInput, set: setPublicInput },
  };
}
