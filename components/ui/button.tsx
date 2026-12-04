import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
const styles = cva("inline-flex items-center justify-center", {
  variants: {
    variant: { default: "button", outline: "outline", link: "plain" },
    size: { default: "", small: "small" },
  },
  defaultVariants: { variant: "default", size: "default" },
});
type ButtonProps = React.ComponentProps<"button"> &
  VariantProps<typeof styles> & { asChild?: boolean };
export function Button({
  asChild = false,
  variant,
  size,
  className = "",
  ...props
}: ButtonProps) {
  const Component = asChild ? Slot : "button";
  return (
    <Component
      data-slot="button"
      className={styles({ variant, size, className })}
      {...props}
    />
  );
}
