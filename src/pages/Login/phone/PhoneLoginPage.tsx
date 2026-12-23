import { useState } from "react";
import { AlertCircle, Eye, EyeOff, ReceiptText, Rocket } from "lucide-react";
import { Input } from "~/components/ui/input";
import { Button } from "~/components/ui/button";
import { Spinner } from "~/components/Spinner";
import { LoaderMany, useStream } from "~/components/Loader";
import { createManyErrorBoundary } from "~/components/createErrorBoundary";
import { Skeleton } from "~/components/ui/skeleton";
import { ErrorComponent } from "~/components/ErrorComponent";
import Redirect from "~/components/Redirect";
import { FieldError, FieldGroup, FieldLabel } from "~/components/ui/field";
import { capitalize, cn } from "~/lib/utils";
import { service } from "~/services";
import { AuthError } from "~/services/auth";
import { CashierError } from "~/services/cashier";
import type { Cashier } from "~/services/cashier";
import { useLoginForm } from "../use-login-form";
import { useFreshForm } from "../use-fresh-form";

const LoginErrorBoundary = createManyErrorBoundary(AuthError, CashierError);

const AVATAR_COLORS = [
  "bg-sky-500",
  "bg-indigo-500",
  "bg-violet-500",
  "bg-rose-500",
  "bg-amber-500",
  "bg-emerald-500",
  "bg-cyan-500",
  "bg-fuchsia-500",
];

function avatarColor(id: string) {
  let sum = 0;
  for (let i = 0; i < id.length; i++) sum += id.charCodeAt(i);
  return AVATAR_COLORS[sum % AVATAR_COLORS.length];
}

function PhonePassword({
  className,
  ...props
}: React.ComponentProps<"input">) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative flex items-center">
      <Input
        type={show ? "text" : "password"}
        className={cn("min-h-11 pr-12", className)}
        {...props}
      />
      <button
        type="button"
        onClick={() => setShow((value) => !value)}
        aria-label={show ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
        className="absolute top-0 right-0 bottom-0 flex w-11 items-center justify-center text-muted-foreground transition-colors hover:text-foreground"
      >
        {show ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
      </button>
    </div>
  );
}

export default function PhoneLoginPage() {
  const auth = useStream(service.auth.changes);
  const cashiers = useStream(service.cashier.get.changes);

  return (
    <div className="flex min-h-dvh w-full flex-col overflow-y-auto bg-muted/40 px-4 pt-[calc(2rem+env(safe-area-inset-top))] pb-[calc(2rem+env(safe-area-inset-bottom))]">
      <div className="mx-auto flex w-full max-w-md flex-col gap-5">
        <div className="flex items-center justify-center gap-3">
          <div className="flex size-12 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-500 to-indigo-600 text-white shadow-sm">
            <ReceiptText className="size-7" />
          </div>
          <span className="text-xl font-bold tracking-tight">Kassir</span>
        </div>

        <LoginErrorBoundary fallback={PhoneLoginError}>
          <LoaderMany res={{ auth, cashiers }} fallback={<PhoneLoginLoading />}>
            {({ auth: user, cashiers }) =>
              user !== null ? (
                <Redirect to="/" />
              ) : (
                <div className="rounded-2xl border bg-card p-4 shadow-sm">
                  {cashiers.length > 0 ? (
                    <PhoneLoginForm cashiers={cashiers} />
                  ) : (
                    <PhoneFreshForm />
                  )}
                </div>
              )
            }
          </LoaderMany>
        </LoginErrorBoundary>
      </div>
    </div>
  );
}

function PhoneLoginError({ error }: { error: AuthError | CashierError }) {
  return (
    <div className="rounded-2xl border bg-card p-4">
      <ErrorComponent title="Aplikasi bermasalah ☠">{error.message}</ErrorComponent>
    </div>
  );
}

function PhoneLoginLoading() {
  return (
    <div
      className="flex flex-col gap-3 rounded-2xl border bg-card p-4 shadow-sm"
      aria-busy="true"
      aria-label="Memuat"
    >
      <Skeleton className="h-8 w-40" />
      <Skeleton className="h-4 w-64" />
      <Skeleton className="mt-2 h-14 w-full" />
      <Skeleton className="h-14 w-full" />
      <Skeleton className="h-14 w-full" />
    </div>
  );
}

function PhoneLoginForm({ cashiers }: { cashiers: Cashier[] }) {
  const { form, error } = useLoginForm();

  return (
    <>
      <div className="mb-4 flex flex-col gap-1">
        <h1 className="text-xl font-bold tracking-tight">Selamat datang 👋</h1>
        <p className="text-sm text-muted-foreground">
          Pilih akun dan masukkan kata sandi untuk masuk.
        </p>
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          form.handleSubmit();
        }}
        className="flex flex-col gap-4"
      >
        <FieldGroup className="gap-4">
          <form.Field name="id">
            {(field) => (
              <div className="flex flex-col gap-2">
                <FieldLabel>Pilih Akun</FieldLabel>
                <div className="flex flex-col gap-2">
                  {cashiers.map((cashier) => {
                    const selected = field.state.value === cashier.id;
                    return (
                      <button
                        key={cashier.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => field.handleChange(cashier.id)}
                        className={cn(
                          "flex min-h-14 w-full items-center gap-3 rounded-xl border p-3 text-left text-sm transition-all focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                          selected
                            ? "border-primary bg-primary/5 ring-1 ring-primary"
                            : "border-border hover:border-primary/40 hover:bg-accent",
                        )}
                      >
                        <span
                          className={cn(
                            "flex size-10 shrink-0 items-center justify-center rounded-full text-base font-semibold text-white",
                            avatarColor(cashier.id),
                          )}
                        >
                          {capitalize(cashier.name).charAt(0)}
                        </span>
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="truncate text-sm font-semibold">
                            {capitalize(cashier.name)}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            {cashier.role === "admin" ? "Admin" : "Kasir"}
                          </span>
                        </span>
                        {selected ? (
                          <span
                            aria-hidden="true"
                            className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary text-xs text-primary-foreground"
                          >
                            ✓
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
                <FieldError errors={field.state.meta.errors} />
              </div>
            )}
          </form.Field>

          <form.Subscribe selector={(state) => state.values.id}>
            {(id) => (
              <form.Field name="password">
                {(field) => (
                  <div className="flex flex-col gap-2">
                    <FieldLabel htmlFor={`phone-${field.name}`}>Kata sandi</FieldLabel>
                    <PhonePassword
                      id={`phone-${field.name}`}
                      name={field.name}
                      value={field.state.value}
                      disabled={id === ""}
                      onChange={(event) => field.handleChange(event.currentTarget.value)}
                      onBlur={field.handleBlur}
                      placeholder={id === "" ? "Pilih akun dulu" : "Masukkan kata sandi"}
                      aria-invalid={error !== null || undefined}
                      className={cn(error !== null && "border-destructive focus-visible:ring-destructive")}
                    />
                    {error === null ? (
                      <div className="min-h-5" aria-hidden="true" />
                    ) : (
                      <p
                        role="alert"
                        className="flex min-h-5 items-center gap-1.5 text-sm text-destructive"
                      >
                        <AlertCircle className="size-4 shrink-0" />
                        {error}
                      </p>
                    )}
                    <FieldError errors={field.state.meta.errors} />
                  </div>
                )}
              </form.Field>
            )}
          </form.Subscribe>

          <form.Subscribe
            selector={(state) => ({
              submitting: state.isSubmitting,
              id: state.values.id,
              password: state.values.password,
            })}
          >
            {({ submitting, id, password }) => (
              <Button
                type="submit"
                className="min-h-11 w-full"
                disabled={submitting || id === "" || password === ""}
              >
                Masuk
                <Spinner when={submitting} />
              </Button>
            )}
          </form.Subscribe>
        </FieldGroup>
      </form>
    </>
  );
}

function PhoneFreshForm() {
  const { form, error } = useFreshForm();

  return (
    <>
      <div className="mb-4 flex flex-col gap-2">
        <span className="flex size-12 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-500 to-indigo-600 text-white">
          <Rocket className="size-6" />
        </span>
        <h1 className="text-xl font-bold tracking-tight">Selamat datang di Kassir</h1>
        <p className="text-sm text-muted-foreground">
          Buat akun admin pertama untuk mulai mengelola toko Anda. 😊
        </p>
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          form.handleSubmit();
        }}
        className="flex flex-col gap-4"
      >
        <FieldGroup className="gap-4">
          <form.Field name="name">
            {(field) => (
              <div className="flex flex-col gap-2">
                <FieldLabel htmlFor={`phone-${field.name}`}>Nama</FieldLabel>
                <Input
                  required
                  id={`phone-${field.name}`}
                  name={field.name}
                  value={field.state.value}
                  onChange={(event) => field.handleChange(event.currentTarget.value)}
                  onBlur={field.handleBlur}
                  placeholder="Nama Anda"
                  className="min-h-11"
                />
                <FieldError errors={field.state.meta.errors} />
              </div>
            )}
          </form.Field>

          <form.Field name="password">
            {(field) => (
              <div className="flex flex-col gap-2">
                <FieldLabel htmlFor={`phone-${field.name}`}>Kata sandi</FieldLabel>
                <PhonePassword
                  id={`phone-${field.name}`}
                  name={field.name}
                  value={field.state.value}
                  onChange={(event) => field.handleChange(event.currentTarget.value)}
                  onBlur={field.handleBlur}
                  placeholder="••••••••"
                />
                <FieldError errors={field.state.meta.errors} />
              </div>
            )}
          </form.Field>

          <form.Field name="confirm">
            {(field) => (
              <div className="flex flex-col gap-2">
                <FieldLabel htmlFor={`phone-${field.name}`}>Ulangi kata sandi</FieldLabel>
                <PhonePassword
                  id={`phone-${field.name}`}
                  name={field.name}
                  value={field.state.value}
                  onChange={(event) => field.handleChange(event.currentTarget.value)}
                  onBlur={field.handleBlur}
                  placeholder="••••••••"
                />
                <FieldError errors={field.state.meta.errors} />
              </div>
            )}
          </form.Field>

          {error === null ? null : (
            <p role="alert" className="flex items-center gap-1.5 text-sm text-destructive">
              <AlertCircle className="size-4 shrink-0" />
              {error}
            </p>
          )}

          <form.Subscribe selector={(state) => state.isSubmitting}>
            {(isSubmitting) => (
              <Button type="submit" className="min-h-11 w-full" disabled={isSubmitting}>
                Buat Akun
                <Spinner when={isSubmitting} />
              </Button>
            )}
          </form.Subscribe>
        </FieldGroup>
      </form>
    </>
  );
}
