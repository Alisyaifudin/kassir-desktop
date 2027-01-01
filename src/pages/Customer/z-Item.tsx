import { Input } from "~/components/ui/input";
import { DeleteBtn } from "./z-DeleteBtn";
import { memo } from "react";
import type { Customer } from "~/services/customer";
import { TextError } from "~/components/TextError";
import { useCustomerForm } from "./use-customer-form";
import { FieldError } from "~/components/ui/field";
import { Button } from "~/components/ui/button";
import { Spinner } from "~/components/Spinner";
import { FIELD_LABELS, SKELETON_ROW } from "./util-customer";
import eq from "fast-deep-equal";

/**
 * One customer, edited in place: the save button appears once a field moved,
 * and Enter still submits the form.
 */
export const Item = memo(function Item({ customer }: { customer: Customer }) {
  const { form, error } = useCustomerForm(customer);
  const nameId = `customer-name-${customer.id}`;
  const phoneId = `customer-phone-${customer.id}`;

  return (
    <li className="py-4 first:pt-0 last:pb-0">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          form.handleSubmit();
        }}
        className="flex flex-col gap-3"
      >
        <div className={SKELETON_ROW}>
          <form.Field name="name">
            {(field) => (
              <div className="flex min-w-0 flex-col gap-1.5">
                <label htmlFor={nameId} className="text-sm font-medium">
                  {FIELD_LABELS.name}
                </label>
                <Input
                  required
                  placeholder="Nama"
                  id={nameId}
                  name={field.name}
                  disabled={field.form.state.isSubmitting}
                  value={field.state.value}
                  onChange={(e) => field.handleChange(e.currentTarget.value)}
                  onBlur={field.handleBlur}
                  aria-autocomplete="list"
                />
                <FieldError errors={field.state.meta.errors} />
              </div>
            )}
          </form.Field>
          <form.Field name="phone">
            {(field) => (
              <div className="flex min-w-0 flex-col gap-1.5">
                <label htmlFor={phoneId} className="text-sm font-medium">
                  {FIELD_LABELS.phone}
                </label>
                <Input
                  placeholder="No. Hp"
                  id={phoneId}
                  name={field.name}
                  inputMode="tel"
                  disabled={field.form.state.isSubmitting}
                  value={field.state.value}
                  onChange={(e) => field.handleChange(e.currentTarget.value)}
                  onBlur={field.handleBlur}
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
                <DeleteBtn name={customer.name} phone={customer.phone} id={customer.id} />
              </div>
            )}
          </form.Subscribe>
        </div>
        <TextError>{error}</TextError>
      </form>
    </li>
  );
}, eq);
