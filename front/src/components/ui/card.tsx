import type { ComponentProps } from "react";
import { cn } from "../../lib/utils";

export const cardClassName = "rounded-lg border border-border bg-card text-card-foreground shadow-xs";

export function Card({ className, ...props }: ComponentProps<"div">) {
  return <div data-slot="card" className={cn(cardClassName, className)} {...props} />;
}
export function CardHeader({ className, ...props }: ComponentProps<"div">) {
  return <div data-slot="card-header" className={cn("flex items-start justify-between gap-4 p-4", className)} {...props} />;
}
export function CardTitle({ className, ...props }: ComponentProps<"h2">) {
  return <h2 data-slot="card-title" className={cn("text-sm font-semibold leading-5 tracking-tight", className)} {...props} />;
}
export function CardDescription({ className, ...props }: ComponentProps<"p">) {
  return <p data-slot="card-description" className={cn("text-xs leading-5 text-muted-foreground", className)} {...props} />;
}
