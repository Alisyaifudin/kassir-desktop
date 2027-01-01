import { Input } from "~/components/ui/input";
import { TextError } from "~/components/TextError";
import { memo } from "react";
import { DeleteBtn } from "./z-DeleteBtn";
import { useSocialForm } from "./use-social-form";
import { FieldError } from "~/components/ui/field";
import { Button } from "~/components/ui/button";
import { Spinner } from "~/components/Spinner";

const ROW = "grid gap-3 md:grid-cols-[minmax(180px,0.8fr)_minmax(0,1.4fr)_auto] md:items-end";

/**
 * One contact, edited in place: the save button appears once a field moved,
 * and Enter still submits the form.
 */
export const Item = memo(function Item({
  id,
  name,
  value,
}: {
  id: string;
  name: string;
  value: string;
}) {
  const { form, error } = useSocialForm({ id, name, value });
  const nameId = `social-name-${id}`;
  const valueId = `social-value-${id}`;

  return (
    <li className="py-4 first:pt-0 last:pb-0">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          form.handleSubmit();
        }}
        className="flex flex-col gap-3"
      >
        <div className={ROW}>
          <form.Field name="name">
            {(field) => (
              <div className="flex min-w-0 flex-col gap-1.5">
                <label htmlFor={nameId} className="text-sm font-medium">
                  Nama Kontak
                </label>
                <Input
                  id={nameId}
                  name={field.name}
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.currentTarget.value)}
                  placeholder="Nama Kontak"
                  aria-autocomplete="list"
                />
                <FieldError errors={field.state.meta.errors} />
              </div>
            )}
          </form.Field>
          <form.Field name="value">
            {(field) => (
              <div className="flex min-w-0 flex-col gap-1.5">
                <label htmlFor={valueId} className="text-sm font-medium">
                  Isian Kontak
                </label>
                <Input
                  id={valueId}
                  name={field.name}
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.currentTarget.value)}
                  placeholder="Isian Kontak"
                  aria-autocomplete="list"
                />
                <FieldError errors={field.state.meta.errors} />
              </div>
            )}
          </form.Field>
          <form.Subscribe
            selector={(state) => ({
              isSubmitting: state.isSubmitting,
              isDirty: state.isDirty,
            })}
          >
            {({ isSubmitting, isDirty }) => (
              <div className="flex items-center gap-1 md:justify-end">
                {isSubmitting ? (
                  <Spinner when />
                ) : isDirty ? (
                  <Button type="submit" size="sm" className="h-9">
                    Simpan
                  </Button>
                ) : null}
                <DeleteBtn id={id} name={name} value={value} />
              </div>
            )}
          </form.Subscribe>
        </div>
        <TextError>{error}</TextError>
      </form>
    </li>
  );
});
