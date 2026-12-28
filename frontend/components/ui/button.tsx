import { cva, type VariantProps } from "class-variance-authority";
import { LoaderCircle } from "lucide-react";
import { Slot } from "radix-ui";
import { cn } from "@/lib/utils";

export const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg font-medium transition-colors disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-emerald text-white hover:bg-emerald-deep",
        outline: "border border-line bg-surface text-ink shadow-card hover:bg-canvas hover:border-edge",
        ghost: "text-ink-2 hover:bg-track hover:text-ink",
        danger: "bg-bad text-white hover:bg-bad-deep",
        soft: "bg-sage text-emerald-deep hover:bg-sage-2",
      },
      size: { sm: "h-8 px-3 text-[13px]", md: "h-9 px-3.5 text-sm", lg: "h-11 px-5 text-[15px]", icon: "size-9" },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

type Props = React.ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean; loading?: boolean };

export function Button({ className, variant, size, asChild, loading, children, disabled, ...props }: Props) {
  if (asChild) return <Slot.Root className={cn(buttonVariants({ variant, size }), className)} {...props}>{children}</Slot.Root>;
  return (
    <button type="button" className={cn(buttonVariants({ variant, size }), loading && "[&>svg:not([data-spinner])]:hidden", className)} disabled={disabled || loading} {...props}>
      {loading && <LoaderCircle data-spinner className="animate-spin" />}
      {children}
    </button>
  );
}
