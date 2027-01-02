import { Either } from "effect";
import { toast } from "sonner";
import { useStream } from "~/components/Loader";
import type { Cashier } from "~/services/cashier";
import { service } from "~/services";
import { CUSTOM_POLICY_ID } from "~/lib/permissions";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { useMutation } from "~/components/Loader";

export function SelectPolicy({ cashier }: { cashier: Cashier }) {
  const policiesRes = useStream(service.policy.get.changes);
  const policies = policiesRes.type === "success" ? policiesRes.data : [];
  const { mutate } = useMutation((policyId: string) =>
    service.cashier.set.policy(cashier.id, policyId),
  );

  async function handleChange(policyId: string) {
    const result = await mutate(policyId);
    if (Either.isLeft(result)) toast.error(result.left.message);
  }

  return (
    <Select value={cashier.policyId} onValueChange={handleChange} disabled={policiesRes.type === "init"}>
      <SelectTrigger className="w-full">
        <SelectValue placeholder="Kebijakan" />
      </SelectTrigger>
      <SelectContent position="item-aligned">
        {policies.map((policy) => (
          <SelectItem key={policy.id} value={policy.id}>
            {policy.name}
          </SelectItem>
        ))}
        <SelectItem value={CUSTOM_POLICY_ID} disabled>
          Custom
        </SelectItem>
      </SelectContent>
    </Select>
  );
}
