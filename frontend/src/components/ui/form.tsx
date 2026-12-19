import { forwardRef, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export const controlStyles =
  "w-full rounded-xl border border-border-pink bg-light-pink px-3.5 py-2.5 text-sm text-ink placeholder:text-muted/70 transition-all focus:border-primary focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary/15 disabled:cursor-not-allowed disabled:opacity-60";

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className, ...props }, ref) {
    return <input ref={ref} className={cn(controlStyles, className)} {...props} />;
  },
);

export const Textarea = forwardRef<
  HTMLTextAreaElement,
  TextareaHTMLAttributes<HTMLTextAreaElement>
>(function Textarea({ className, ...props }, ref) {
  return <textarea ref={ref} className={cn(controlStyles, "min-h-24 resize-y", className)} {...props} />;
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(
  function Select({ className, ...props }, ref) {
    return <select ref={ref} className={cn(controlStyles, "cursor-pointer pr-8", className)} {...props} />;
  },
);

export function Field({
  label,
  hint,
  error,
  required,
  group = false,
  children,
  className,
}: {
  label: string;
  hint?: string;
  error?: string;
  required?: boolean;
  group?: boolean;
  children: ReactNode;
  className?: string;
}) {
  const classes = cn("flex flex-col gap-1.5", className);
  const content = (
    <>
      <span className="text-xs font-semibold text-ink">
        {label}
        {required && <span className="ml-1 text-expense">*</span>}
      </span>
      {children}
      {hint && !error && <span className="text-[11px] text-muted">{hint}</span>}
      {error && <span className="text-[11px] font-medium text-expense">{error}</span>}
    </>
  );

  // Labels cannot contain multiple interactive controls (e.g. file input plus
  // a checkbox); render a labelled group instead so every control works.
  return group ? (
    <div role="group" aria-label={label} className={classes}>
      {content}
    </div>
  ) : (
    <label className={classes}>{content}</label>
  );
}
