import { useEffect, useState, type CSSProperties } from "react";
import { ChevronRight, LogOut } from "lucide-react";
import { Spinner } from "~/components/Spinner";
import { TextError } from "~/components/TextError";
import { Button } from "~/components/ui/button";
import { useDeviceId } from "~/hooks/use-device-id";
import { useTheme } from "~/hooks/use-theme";
import { useUser } from "~/hooks/use-user";
import { useZoom } from "~/hooks/use-zoom";
import { version } from "~/lib/constants";
import { capitalize, cn } from "~/lib/utils";
import { PhoneSheet } from "~/phone/ui/PhoneSheet";
import { zoomLevelsForViewport, zoomPercent } from "~/services/zoom";
import { Link } from "~/services/route/react";
import { useLogout } from "../use-logout";
import { useNav } from "../use-nav";
import type { NavItem } from "../util-nav";
import { PhoneSwitchRow } from "./PhoneControls";

const ROLE_LABEL = { admin: "Admin", user: "Kasir" } as const;

export function PhoneSettingHubPage() {
  const user = useUser();
  const deviceId = useDeviceId();
  const handleLogout = useLogout();
  const { groups } = useNav();
  const { theme, preference, pending, error, change } = useTheme();
  const [logoutOpen, setLogoutOpen] = useState(false);

  const name = capitalize(user.name);
  const dark = theme === "dark";
  const akun = groups
    .filter((group) => group.section === "Akun" || group.section === "Toko")
    .flatMap((group) => group.items);
  const sistem = groups
    .filter((group) => group.section === "Sistem")
    .flatMap((group) => group.items);

  return (
    <div className="flex w-full flex-col gap-4 px-4 py-4 pb-6">
      <section className="flex items-center gap-3 rounded-2xl border bg-card p-4 shadow-sm">
        <span
          aria-hidden="true"
          className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary/10 text-base font-semibold text-primary"
        >
          {name.charAt(0)}
        </span>
        <div className="flex min-w-0 flex-1 flex-col">
          <p className="truncate text-base font-semibold">{name}</p>
          <p className="text-sm text-muted-foreground">
            Masuk sebagai {ROLE_LABEL[user.role]}
          </p>
          {deviceId === null ? null : (
            <p className="mt-1 flex min-w-0 items-baseline gap-1.5 text-xs text-muted-foreground">
              <span className="shrink-0">ID perangkat</span>
              <span className="truncate font-mono select-all" title={deviceId}>
                {deviceId}
              </span>
            </p>
          )}
        </div>
      </section>

      <Group title="Akun">
        <ul className="flex flex-col divide-y rounded-2xl border bg-card shadow-sm">
          {akun.map((item) => (
            <li key={item.path}>
              <HubRow item={item} />
            </li>
          ))}
          <li>
            <button
              type="button"
              onClick={() => setLogoutOpen(true)}
              className="flex min-h-14 w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-destructive/10 text-destructive">
                <LogOut aria-hidden="true" className="size-5" />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="font-medium text-destructive">Keluar</span>
                <span className="text-sm text-muted-foreground">Keluar dari akun ini</span>
              </span>
              <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
            </button>
          </li>
        </ul>
      </Group>

      {sistem.length > 0 ? (
        <Group title="Sistem">
          <ul className="flex flex-col divide-y rounded-2xl border bg-card shadow-sm">
            {sistem.map((item) => (
              <li key={item.path}>
                <HubRow item={item} />
              </li>
            ))}
          </ul>
        </Group>
      ) : null}

      <Group title="Tampilan">
        <div className="flex flex-col gap-2">
          <PhoneSwitchRow
            label="Mode gelap"
            description={
              preference === "system"
                ? "Mengikuti pengaturan tampilan sistem"
                : "Berlaku langsung untuk seluruh aplikasi di mesin ini"
            }
            stateLabel={dark ? "Aktif" : "Nonaktif"}
            checked={dark}
            disabled={pending}
            onChange={(next) => void change(next ? "dark" : "light")}
          />
          {pending ? (
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Spinner when /> Menyimpan tampilan…
            </span>
          ) : null}
          <TextError>{error?.message ?? null}</TextError>
          <PhoneZoomRow />
        </div>
      </Group>

      <p className="px-1 text-xs text-muted-foreground">Kassir versi {version}</p>

      <PhoneSheet
        open={logoutOpen}
        onOpenChange={setLogoutOpen}
        title="Keluar dari akun?"
        description="Sesi akun ini akan diakhiri dan kamu kembali ke layar masuk."
        footer={
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              className="min-h-11 flex-1"
              onClick={() => setLogoutOpen(false)}
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="min-h-11 flex-1"
              onClick={handleLogout}
            >
              Keluar
            </Button>
          </div>
        }
      >
        <p className="text-sm text-muted-foreground">
          Mesin ini akan kembali ke daftar akun. Data yang sudah tersimpan tetap aman.
        </p>
      </PhoneSheet>
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="px-1 text-sm font-medium text-muted-foreground">{title}</h2>
      {children}
    </section>
  );
}

function HubRow({ item }: { item: NavItem }) {
  const Icon = item.icon;
  return (
    <Link
      to={item.path}
      behavior="push"
      className={cn(
        "flex min-h-14 w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
      )}
    >
      <span
        className="tone flex size-10 shrink-0 items-center justify-center rounded-xl bg-secondary"
        style={{ "--tone-hue": item.hue } as CSSProperties}
      >
        <Icon aria-hidden="true" className="size-5 text-[var(--tone)]" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-medium">{item.label}</span>
        <span className="text-sm text-muted-foreground">{item.description}</span>
      </span>
      <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
    </Link>
  );
}

function PhoneZoomRow() {
  const { zoom, pending, error, change } = useZoom();
  const [viewport, setViewport] = useState(() =>
    typeof window === "undefined" ? 0 : window.innerWidth,
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onResize = () => setViewport(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Keep every offered level above the phone layout floor; a phone-width viewport
  // only fits 100%, so the row disappears instead of offering a layout-breaking stop.
  const levels = zoomLevelsForViewport(viewport, zoom);
  if (levels.length <= 1) return null;

  return (
    <div className="flex flex-col gap-2 rounded-xl border bg-card p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-sm font-medium">Perbesaran</span>
          <span className="text-xs text-muted-foreground">
            Berlaku langsung untuk seluruh aplikasi di mesin ini
          </span>
        </div>
        <span className="flex items-center gap-1 text-sm font-semibold tabular-nums">
          <Spinner when={pending} />
          {zoomPercent(zoom)}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {levels.map((level) => (
          <Button
            key={level}
            type="button"
            variant={level === zoom ? "default" : "outline"}
            aria-pressed={level === zoom}
            className="min-h-11"
            onClick={() => void change(level)}
          >
            {zoomPercent(level)}
          </Button>
        ))}
      </div>
      <TextError>{error?.message ?? null}</TextError>
    </div>
  );
}
