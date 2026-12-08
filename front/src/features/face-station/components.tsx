import type { ButtonHTMLAttributes, ReactNode } from "react";
import { AlertCircle, LoaderCircle, X } from "lucide-react";
import { Button as UiButton } from "../../components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle, cardClassName } from "../../components/ui/card";
import { cn } from "../../lib/utils";

export const panelClass = `overflow-hidden ${cardClassName}`;

export function Button({
  tone = "secondary",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: "primary" | "secondary" | "danger" }) {
  const variants = { primary: "default", secondary: "outline", danger: "destructive" } as const;
  return <UiButton variant={variants[tone]} className={className} {...props} />;
}

export function ModalCloseButton({ onClick, label = "Cerrar", disabled }: { onClick: () => void; label?: string; disabled?: boolean }) {
  return (
    <Button type="button" className="size-9 shrink-0 p-0 text-muted-foreground" aria-label={label} onClick={onClick} disabled={disabled}>
      <X size={17} aria-hidden="true" />
    </Button>
  );
}

export function MetricCard({ label, value, detail, accent = "emerald", className }: { label: string; value: ReactNode; detail: ReactNode; accent?: "emerald" | "blue" | "violet" | "amber"; className?: string }) {
  const accents = {
    emerald: "bg-emerald-500",
    blue: "bg-blue-500",
    violet: "bg-violet-500",
    amber: "bg-amber-500",
  };
  return (
    <Card className={cn("station-metric min-w-0 p-4", className)}>
      <p className="flex items-center gap-2 text-xs font-medium text-muted-foreground"><span className={`size-1.5 shrink-0 rounded-full ${accents[accent]}`} />{label}</p>
      <strong className="mt-2 block truncate text-2xl font-semibold leading-none tracking-tight tabular-nums">{value}</strong>
      {detail ? <small className="mt-2 block text-[11px] leading-4 text-muted-foreground">{detail}</small> : null}
    </Card>
  );
}

export function SectionHeading({ eyebrow, title, description, action }: { eyebrow?: string; title: string; description?: string; action?: ReactNode }) {
  return (
    <CardHeader className="flex-col border-b border-border sm:flex-row">
      <div className="min-w-0">
        {eyebrow ? <p className="mb-1 text-[11px] font-medium text-muted-foreground">{eyebrow}</p> : null}
        <CardTitle>{title}</CardTitle>
        {description ? <CardDescription className="mt-1 max-w-2xl">{description}</CardDescription> : null}
      </div>
      {action}
    </CardHeader>
  );
}

export function EmptyState({ title, detail, error = false, action }: { title: string; detail?: string; error?: boolean; action?: ReactNode }) {
  return (
    <div className="col-span-full flex min-h-40 flex-col items-center justify-center px-6 py-8 text-center">
      <span className={`mb-3 grid size-10 place-items-center rounded-lg border ${error ? "border-red-200 bg-red-50 text-red-600" : "border-border bg-muted text-muted-foreground"}`}>
        {error ? <AlertCircle size={20} /> : <span className="text-lg font-bold">···</span>}
      </span>
      <strong className="text-sm text-zinc-800">{title}</strong>
      {detail ? <p className="mt-1.5 max-w-md text-xs leading-5 text-zinc-500">{detail}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function LoadingState({ label = "Cargando datos locales..." }: { label?: string }) {
  return (
    <div className="col-span-full flex min-h-44 items-center justify-center gap-2 text-xs font-medium text-zinc-500">
      <LoaderCircle className="animate-spin text-emerald-700" size={18} /> {label}
    </div>
  );
}

export function FilterChip({ active, children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { active: boolean }) {
  return (
    <button
      aria-pressed={active}
      className={`min-h-8 rounded-md border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 ${active ? "border-border bg-muted text-foreground" : "border-transparent bg-transparent text-muted-foreground hover:bg-muted hover:text-foreground"}`}
      type="button"
      {...props}
    >
      {children}
    </button>
  );
}

export function StatusDot({ ok, warning = false, label }: { ok: boolean; warning?: boolean; label: string }) {
  const tone = ok ? "border-emerald-400/30 text-emerald-50" : warning ? "border-amber-300/30 text-amber-50" : "border-red-300/30 text-red-50";
  const dot = ok ? "bg-emerald-400" : warning ? "bg-amber-400" : "bg-red-400";
  return (
    <span className={`inline-flex min-h-8 items-center gap-2 rounded-full border bg-white/5 px-3 text-[10px] font-bold ${tone}`}>
      <i className={`size-1.5 rounded-full ${dot}`} /> {label}
    </span>
  );
}
