import { Button } from "~/components/ui/button";
import { Spinner } from "~/components/Spinner";
import { TextError } from "~/components/TextError";
import { useBack, useLocation } from "~/services/route/react";
import { useExtraForm } from "../use-extra-form";
import { phoneSlot, usePhoneScroll } from "~/phone/ui/use-phone-scroll";
import { PhoneExtraFields } from "./PhoneExtraForm";

export function PhoneNewExtraPage() {
  const { form, error } = useExtraForm();
  const back = useBack("/extras");
  const { pathname, search } = useLocation();
  const scrollRef = usePhoneScroll(phoneSlot(pathname, search, "extras-new"));

  return (
    <main className="flex h-full min-h-0 flex-col overflow-hidden">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          form.handleSubmit();
        }}
        className="flex h-full min-h-0 flex-col overflow-hidden"
      >
        <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
          <div className="flex flex-col gap-3 pb-2">
            <form.Subscribe selector={(state) => state.isSubmitting}>
              {(isSubmitting) => (
                <PhoneExtraFields form={form} disabled={isSubmitting} />
              )}
            </form.Subscribe>
            <TextError>{error}</TextError>
          </div>
        </div>
        <form.Subscribe selector={(state) => state.isSubmitting}>
          {(isSubmitting) => (
            <div className="flex shrink-0 gap-2 border-t-2 border-foreground bg-background px-3 py-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))]">
              <Button
                type="button"
                variant="outline"
                className="min-h-11 flex-1 rounded-none border border-border"
                disabled={isSubmitting}
                onClick={back}
              >
                Batal
              </Button>
              <Button type="submit" className="min-h-11 flex-1 rounded-none border border-border" disabled={isSubmitting}>
                Simpan
                <Spinner when={isSubmitting} />
              </Button>
            </div>
          )}
        </form.Subscribe>
      </form>
    </main>
  );
}
