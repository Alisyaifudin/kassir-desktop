import type { Pocket } from "~/services/money";
import { useCan } from "~/hooks/use-user";
import { Name } from "./z-Name";
import { PocketSettings } from "./z-Settings";
import { TimePicker } from "./z-TimePicker";

export function Header({ pocket }: { pocket: Pocket }) {
  const can = useCan();
  const canManage = can("money.manage");
  return (
    <header className="flex items-center justify-between">
      {canManage ? (
        <Name name={pocket.name} pocketId={pocket.id} />
      ) : (
        <h1 className="flex-1 text-2xl font-bold">{pocket.name}</h1>
      )}
      <div className="flex items-center gap-3">
        <TimePicker />
        {canManage ? <PocketSettings pocket={pocket} /> : null}
      </div>
    </header>
  );
}
