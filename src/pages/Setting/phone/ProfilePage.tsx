import { useEffect, useRef, useState } from "react";
import { Spinner } from "~/components/Spinner";
import { TextError } from "~/components/TextError";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { useUpdateName } from "../Profile/use-update-name";
import { useUpdatePassword } from "../Profile/use-update-password";
import { PhoneCard, PhoneField, PhonePasswordField } from "./PhoneControls";

export function PhoneProfilePage() {
  return (
    <div className="flex min-h-full flex-1 flex-col">
      <div className="flex-1 space-y-4 px-4 py-4">
        <p className="text-sm text-muted-foreground">Nama dan kata sandi akun</p>
        <NameCard />
        <PasswordCard />
        <p className="rounded-2xl border border-primary/20 bg-primary/5 p-3 text-sm text-muted-foreground">
          Perubahan nama dan kata sandi berlaku untuk akun yang sedang masuk di perangkat ini.
        </p>
      </div>
    </div>
  );
}

function useSavedTransition(loading: boolean, error: string | null) {
  const [saved, setSaved] = useState(false);
  const wasLoading = useRef(false);
  useEffect(() => {
    if (wasLoading.current && !loading && error === null) {
      setSaved(true);
      const timer = setTimeout(() => setSaved(false), 2500);
      wasLoading.current = loading;
      return () => clearTimeout(timer);
    }
    wasLoading.current = loading;
    return undefined;
  }, [loading, error]);
  return saved;
}

function NameCard() {
  const { loading, error, name, handleSubmit } = useUpdateName();
  const saved = useSavedTransition(loading, error);
  return (
    <PhoneCard title="Nama Akun">
      <form
        onSubmit={(event) => {
          void handleSubmit(event);
        }}
        className="flex flex-col gap-3"
      >
        <PhoneField
          label="Nama"
          htmlFor="phone-profile-name"
          helper="Nama ini muncul di riwayat transaksi."
        >
          <Input
            id="phone-profile-name"
            disabled={loading}
            value={name.value}
            onChange={(event) => name.set(event.currentTarget.value)}
            required
            className="min-h-11 w-full min-w-0 rounded-xl"
          />
        </PhoneField>
        <TextError>{error}</TextError>
        {saved ? (
          <p role="status" className="text-sm text-emerald-600 dark:text-emerald-400">
            Nama tersimpan.
          </p>
        ) : null}
        <Button className="min-h-11 w-full" disabled={loading}>
          Simpan <Spinner when={loading} />
        </Button>
      </form>
    </PhoneCard>
  );
}

function PasswordCard() {
  const { error, handleSubmit, loading, password } = useUpdatePassword();
  const saved = useSavedTransition(loading, error);
  return (
    <PhoneCard title="Kata Sandi">
      <form
        onSubmit={(event) => {
          void handleSubmit(event);
        }}
        className="flex flex-col gap-3"
      >
        <PhoneField
          label="Kata Sandi Baru"
          htmlFor="phone-profile-password"
          helper="Masukkan kata sandi baru lalu simpan."
        >
          <PhonePasswordField
            id="phone-profile-password"
            name="password"
            value={password.value}
            onChange={password.set}
            disabled={loading}
            placeholder="Kata sandi baru"
          />
        </PhoneField>
        <TextError>{error}</TextError>
        {saved ? (
          <p role="status" className="text-sm text-emerald-600 dark:text-emerald-400">
            Kata sandi diperbarui.
          </p>
        ) : null}
        <Button disabled={loading} className="min-h-11 w-full">
          Simpan <Spinner when={loading} />
        </Button>
      </form>
    </PhoneCard>
  );
}
