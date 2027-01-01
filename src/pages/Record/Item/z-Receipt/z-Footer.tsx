import { Show } from "~/components/Show";
import type { RecordMethod } from "~/services/record";
import type { Social } from "~/services/social";
import { publicMethodLabel } from "./format-method";

export function Footer({
  footers,
  socials,
  totalProductTypes,
  totalQty,
  methods,
  customer,
  supplier,
}: {
  footers: string[];
  socials: Social[];
  totalProductTypes: number;
  totalQty: number;
  methods: RecordMethod[];
  customer: { name: string; phone: string };
  supplier: string;
}) {
  const phone = "xxxxxxx" + customer.phone.slice(-5, -1);
  const methodText = methods.map(publicMethodLabel).join(", ");

  return (
    <>
      <div className="flex justify-between">
        <p>{totalProductTypes} Jenis/{totalQty} pcs</p>
        <p>{methodText}</p>
      </div>
      <Show when={supplier.trim() !== ""}>
        <p>Pemasok: {supplier}</p>
      </Show>
      <Show when={customer.name !== "" && customer.phone !== ""}>
        <p>
          Pelanggan: {customer.name} ({phone})
        </p>
      </Show>
      <div className="flex items-center flex-col">
        {footers.map((text, index) => (
          <p className="text-center" key={index}>
            {text}
          </p>
        ))}
      </div>
      <div>
        {socials.map((social) => (
          <p key={social.id}>
            {social.name}: {social.value}
          </p>
        ))}
      </div>
    </>
  );
}
