import type { ComponentProps } from "react";
import { cn } from "../../lib/utils";

const variants = {
  default: "border-transparent bg-secondary text-secondary-foreground",
  outline: "border-border bg-card text-muted-foreground",
  success: "border-emerald-200 bg-emerald-50 text-emerald-800",
  warning: "border-amber-200 bg-amber-50 text-amber-800",
  destructive: "border-red-200 bg-red-50 text-red-700",
};
export function Badge({ className, variant = "default", ...props }:
  ComponentProps<"span"> & { variant?: keyof typeof variants }) {
  return <span data-slot="badge" className={cn(
    "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border px-2 py-0.5 text-[10px] font-medium leading-4",
    variants[variant], className,
  )} {...props} />;
}
