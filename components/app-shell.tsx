"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useMemo } from "react";
import { BarChart3, ChefHat, ClipboardList, ContactRound, CreditCard, FileBadge2, Grid2X2, LayoutDashboard, ListChecks, LogOut, PackageSearch, Printer, ShieldCheck, ShoppingCart, WalletCards, Wine } from "lucide-react";
import { Brand } from "@/components/brand";
import { ConnectionStatus } from "@/components/connection-status";
import { changeProductSearchMode } from "@/components/product-search-mode";

export type ShellUser = { displayName: string; username: string; role: string; permissions: string[] };

const AppUserContext = createContext<ShellUser | null>(null);

export function useAppUser() {
  const user = useContext(AppUserContext);
  if (!user) throw new Error("AppShell no está disponible");
  return user;
}

const operationItems = [
  { href: "/dashboard", label: "Resumen", icon: LayoutDashboard, permission: "dashboard.view", shortcut: "F1" },
  { href: "/floor", label: "Salón", icon: Grid2X2, permission: "floor.view", shortcut: "F2" },
  { href: "/active-tables", label: "Mesas activas", icon: ListChecks, permission: "floor.view", shortcut: null },
  { href: "/kitchen", label: "Cocina", icon: ChefHat, permission: "kitchen.view", shortcut: "F3" },
  { href: "/bar", label: "Barra", icon: Wine, permission: "kitchen.view", shortcut: "F4" },
  { href: "/direct-sales", label: "Ventas directas", icon: ShoppingCart, permission: "cash.view", shortcut: "F5" },
  { href: "/products", label: "Productos", icon: PackageSearch, permission: "products.view", shortcut: "F6" },
  { href: "/purchases", label: "Pedidos", icon: ClipboardList, permission: "stock.view", shortcut: "F7" },
  { href: "/cash", label: "Caja", icon: WalletCards, permission: "cash.view", shortcut: "F8" },
  { href: "/current-accounts", label: "Cuentas corrientes", icon: ContactRound, permission: "orders.view", shortcut: null },
  { href: "/reports", label: "Reportes", icon: BarChart3, permission: "reports.view", shortcut: "F9" },
];

const administrationItems = [
  { href: "/roles", label: "Roles y permisos", icon: ShieldCheck, permission: "users.manage", shortcut: "F10" },
  { href: "/payment-methods", label: "Medios de pago", icon: CreditCard, permission: "settings.manage", shortcut: null },
  { href: "/fiscal", label: "Facturación electrónica", icon: FileBadge2, permission: "settings.manage", shortcut: null },
  { href: "/printers", label: "Impresoras", icon: Printer, permission: "settings.manage", shortcut: null },
];

export function AppShell({ user, children }: { user: ShellUser; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const operationNav = useMemo(() => operationItems.filter((item) => user.permissions.includes(item.permission)), [user.permissions]);
  const administrationNav = useMemo(() => administrationItems.filter((item) => user.permissions.includes(item.permission)), [user.permissions]);
  const nav = useMemo(() => [...operationNav, ...administrationNav], [operationNav, administrationNav]);
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const search = [...document.querySelectorAll<HTMLInputElement>('input[type="search"], input[placeholder*="Código de barras"], input[placeholder*="código de barras"], input[placeholder*="Nombre del producto"], input[placeholder*="nombre del producto"]')]
        .find((input) => !input.disabled && input.getClientRects().length > 0);
      search?.focus();
      search?.select();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [pathname]);
  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if (event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.key === "F11") {
        const inputs = [...document.querySelectorAll<HTMLInputElement>('input[type="search"], input[placeholder*="Nombre"], input[placeholder*="Buscar"], input[placeholder*="Buscá"]')];
        const search = inputs.find((input) => !input.disabled && input.getClientRects().length > 0);
        if (!search) return;
        event.preventDefault();
        changeProductSearchMode();
        search.focus();
        search.select();
        return;
      }
      const item = nav.find((candidate) => candidate.shortcut === event.key);
      if (!item) return;
      event.preventDefault();
      router.push(item.href);
    };
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, [nav, router]);
  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
    router.refresh();
  }
  return (
    <AppUserContext.Provider value={user}>
    <div className="min-h-screen">
      <aside className="app-shell-navigation fixed inset-y-0 left-0 z-30 hidden w-[224px] flex-col border-r border-line bg-[#101010] p-3 md:flex">
        <div className="px-2 py-2"><Brand /></div>
        <nav aria-label="Principal" className="mt-5 space-y-0.5">
          <p className="mb-2 px-2.5 text-[9px] font-bold uppercase tracking-[.16em] text-[#777777]">Operación</p>
          {operationNav.map((item) => {
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return <Link key={item.href} href={item.href} className={`relative flex min-h-10 items-center gap-2.5 rounded-md px-2.5 text-[13px] font-semibold transition-colors ${active ? "bg-panel text-[#eeeeee] before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:bg-amber" : "text-[#a3a3a3] hover:bg-panel hover:text-cream"}`}><item.icon className="h-[17px] w-[17px]" />{item.label}</Link>;
          })}
          {administrationNav.length > 0 && <><p className="mb-2 mt-5 px-2.5 text-[9px] font-bold uppercase tracking-[.16em] text-[#777777]">Administración</p>{administrationNav.map((item) => {
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return <Link key={item.href} href={item.href} className={`relative flex min-h-10 items-center gap-2.5 rounded-md px-2.5 text-[13px] font-semibold transition-colors ${active ? "bg-panel text-[#eeeeee] before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:bg-amber" : "text-[#a3a3a3] hover:bg-panel hover:text-cream"}`}><item.icon className="h-[17px] w-[17px]" />{item.label}</Link>;
          })}</>}
        </nav>
        <div className="mt-auto border-t border-line pt-4">
          <div className="mb-4 px-2"><ConnectionStatus /></div>
          <div className="flex items-center gap-2.5 rounded-lg bg-panel p-2">
            <div className="grid h-8 w-8 shrink-0 place-items-center rounded-md border border-line bg-[#2b2b2b] text-xs font-black text-[#d1d1d1]">{user.displayName.slice(0, 2).toUpperCase()}</div>
            <div className="min-w-0"><p className="truncate text-sm font-bold">{user.displayName}</p><p className="truncate text-[11px] text-[#7c7c7c]">{user.role}</p></div>
            <button onClick={logout} title="Cerrar sesión" className="ml-auto rounded-lg p-2 text-[#7b7b7b] transition hover:bg-ink hover:text-danger"><LogOut className="h-4 w-4" /></button>
          </div>
        </div>
      </aside>
      <header className="app-shell-navigation sticky top-0 z-20 flex h-16 items-center justify-between border-b border-line bg-[#101010]/90 px-4 backdrop-blur md:hidden">
        <Brand compact /><ConnectionStatus />
        <button onClick={logout} aria-label="Cerrar sesión" className="rounded-xl border border-line p-2.5 text-[#9f9f9f]"><LogOut className="h-4 w-4" /></button>
      </header>
      <div className="app-shell-navigation mobile-scroll flex gap-2 overflow-x-auto border-b border-line px-4 py-2 md:hidden">
        {nav.map((item) => <Link key={item.href} href={item.href} className={`flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold ${pathname.startsWith(item.href) ? "bg-amber text-ink" : "bg-panel text-[#a4a4a4]"}`}><item.icon className="h-4 w-4" />{item.label}</Link>)}
      </div>
      <main className="px-4 py-4 md:ml-[224px] md:px-6 md:py-4 xl:px-7">{children}</main>
    </div>
    </AppUserContext.Provider>
  );
}
