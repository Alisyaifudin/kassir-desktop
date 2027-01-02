import {
  Building2,
  Database,
  History,
  ImageDown,
  Printer,
  RefreshCw,
  ShieldCheck,
  User,
  type LucideIcon,
} from "lucide-react";
import { hasPermission, type PermissionCode } from "~/lib/permissions";

type Section = "Akun" | "Toko" | "Sistem";

export type NavItem = {
  label: string;
  path: string;
  /** One plain sentence on what the screen holds, short enough to sit under the label. */
  description: string;
  icon: LucideIcon;
  /**
   * Accent hue in oklch degrees: the colour of the glyph only. The row, the panel
   * and the canvas stay neutral, so a hue names a destination without tinting a
   * surface (the lightness/chroma live in `.tone`, global.css).
   */
  hue: number;
  section: Section;
  /** Permission required to open the page; omitted for the always-available profile. */
  permission?: PermissionCode;
};

/**
 * The single source of truth for `/setting/*` destinations, read by both the
 * index row list (`z-NavRow`) and the desktop sidebar (`z-NavPanel`).
 *
 * Sections follow the order they appear here.
 */
const settingsNav: NavItem[] = [
  {
    label: "Profil",
    path: "/setting/profile",
    description: "Nama dan kata sandi akun",
    icon: User,
    hue: 255,
    section: "Akun",
  },
  {
    label: "Toko",
    path: "/setting/shop",
    description: "Identitas toko dan opsi kasir",
    icon: Building2,
    hue: 150,
    section: "Toko",
    permission: "shop.profile.edit",
  },
  {
    label: "Data",
    path: "/setting/data",
    description: "Unduh dan unggah data aplikasi",
    icon: Database,
    hue: 55,
    section: "Sistem",
    permission: "data.manage",
  },
  {
    label: "Gambar",
    path: "/setting/image",
    description: "Perkecil dan rapikan gambar yang tersimpan",
    icon: ImageDown,
    hue: 285,
    section: "Sistem",
    permission: "image.manage",
  },
  {
    label: "Sinkronisasi",
    path: "/setting/sync",
    description: "Hubungkan aplikasi ke server dan kirim data",
    icon: RefreshCw,
    hue: 230,
    section: "Sistem",
    permission: "device.manage",
  },
  {
    label: "Printer",
    path: "/setting/printer",
    description: "Printer dan lebar kertas untuk cetak struk",
    icon: Printer,
    hue: 200,
    section: "Sistem",
    permission: "printer.manage",
  },
  {
    label: "Aktivitas",
    path: "/setting/activity",
    description: "Catat dan telusuri semua aktivitas pengguna",
    icon: History,
    hue: 320,
    section: "Sistem",
    permission: "audit.view",
  },
  {
    label: "Kebijakan",
    path: "/setting/policies",
    description: "Atur nama dan izin akses tiap kebijakan",
    icon: ShieldCheck,
    hue: 175,
    section: "Sistem",
    permission: "policy.manage",
  },
];

/** Flat list of the destinations these permissions may open, in sidebar order. */
export function navOf(permissions: readonly string[]) {
  return settingsNav.filter(
    (item) => item.permission === undefined || hasPermission(permissions, item.permission),
  );
}

/**
 * The destination a settings screen belongs to. The screen's head quotes the hub
 * verbatim from here, so the row you clicked and the page you landed on can never
 * start describing themselves differently.
 */
export function navItemOf(path: string): NavItem {
  const item = settingsNav.find((it) => it.path === path);
  if (item === undefined) throw new Error(`Unknown settings path: ${path}`);
  return item;
}

/** The destinations these permissions may open, grouped by section, empty sections dropped. */
export function navGroupsOf(permissions: readonly string[]) {
  const groups = new Map<Section, NavItem[]>();
  for (const item of navOf(permissions)) {
    const group = groups.get(item.section);
    if (group) group.push(item);
    else groups.set(item.section, [item]);
  }
  return [...groups].map(([section, items]) => ({ section, items }));
}
