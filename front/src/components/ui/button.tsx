import type { ComponentProps } from "react";
import { cn } from "../../lib/utils";

type ButtonVariant = "default" | "outline" | "secondary" | "ghost" | "destructive";
type ButtonSize = "default" | "sm" | "icon";

const variants: Record<ButtonVariant, string> = {
  default: "bg-primary text-primary-foreground shadow-xs hover:bg-primary/90",
  outline: "border border-input bg-background text-foreground shadow-xs hover:bg-accent hover:text-accent-foreground",
  secondary: "bg-secondary text-secondary-foreground hover:bg-secondary/80",
  ghost: "text-muted-foreground hover:bg-accent hover:text-accent-foreground",
  destructive: "bg-destructive/10 text-destructive hover:bg-destructive/15",
};
const sizes: Record<ButtonSize, string> = {
  default: "min-h-9 px-3 py-2 text-xs",
  sm: "min-h-8 px-2.5 py-1.5 text-xs",
  icon: "size-9 p-2",
};

/** Native-button adaptation of the shadcn/ui variant and focus conventions. */
export function Button({ className, variant = "default", size = "default", ...props }:
  ComponentProps<"button"> & { variant?: ButtonVariant; size?: ButtonSize }) {
  return <button data-slot="button" className={cn(
    "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0",
    variants[variant], sizes[size], className,
  )} {...props} />;
}
