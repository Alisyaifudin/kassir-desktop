import { Either } from "effect";
import { useState } from "react";
import { useMutation } from "~/components/Loader";
import { service } from "~/services";
import { useMethod } from "./use-method";

/** The add dialog: two names, filed under whichever tab is open. */
export function useNew(onClose: () => void) {
  const [kind] = useMethod();
  const [internalInput, setInternal] = useState("");
  const [publicInput, setPublic] = useState("");
  const [invalid, setInvalid] = useState<null | string>(null);
  const { pending, error, mutate } = useMutation(
    (input: { internalName: string; publicName: string; kind: typeof kind }) =>
      service.method.add(input),
  );

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const internalName = internalInput.trim();
    // A blank internal name would leave a nameless row in the list and the POS picker.
    if (internalName === "") {
      setInvalid("Nama internal harus diisi");
      return;
    }
    setInvalid(null);
    // A blank public name is the internal name: the customer-facing label has a
    // sensible default instead of an empty row.
    const publicName = publicInput.trim() || internalName;
    const result = await mutate({ internalName, publicName, kind });
    if (Either.isLeft(result)) return;
    setInternal("");
    setPublic("");
    onClose();
  }

  return {
    error: invalid ?? error?.message ?? null,
    loading: pending,
    handleSubmit,
    internal: { value: internalInput, set: setInternal },
    publicName: { value: publicInput, set: setPublic },
  };
}
