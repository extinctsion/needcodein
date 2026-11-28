import { useId, type ComponentProps, type ReactNode } from "react";
import { cn } from "@/lib/cn";

// Form controls always have a <label>. Pass `hideLabel` to keep it for screen readers only
// (for example the header search box, whose placeholder is not a label).

type FieldProps = {
  label: ReactNode;
  hideLabel?: boolean;
  hint?: ReactNode;
  error?: ReactNode;
};

export const controlClasses =
  "w-full rounded-control border border-border bg-bg text-[15px] text-text " +
  "placeholder:text-muted disabled:cursor-not-allowed disabled:opacity-60 " +
  "aria-invalid:border-accent";

function Field({
  id,
  label,
  hideLabel,
  hint,
  error,
  className,
  children,
}: FieldProps & { id: string; className?: string; children: ReactNode }) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className={hideLabel ? "sr-only" : "text-sm font-semibold text-text"}>
        {label}
      </label>
      {children}
      {hint && !error ? (
        <p id={`${id}-hint`} className="text-[13px] text-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="text-[13px] font-medium text-accent-text">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function describedBy(id: string, { hint, error }: Pick<FieldProps, "hint" | "error">) {
  if (error) return `${id}-error`;
  if (hint) return `${id}-hint`;
  return undefined;
}

type InputProps = Omit<ComponentProps<"input">, "id"> &
  FieldProps & { id?: string; fieldClassName?: string };

export function Input({
  label,
  hideLabel,
  hint,
  error,
  id: idProp,
  className,
  fieldClassName,
  ...props
}: InputProps) {
  const generated = useId();
  const id = idProp ?? generated;
  return (
    <Field
      id={id}
      label={label}
      hideLabel={hideLabel}
      hint={hint}
      error={error}
      className={fieldClassName}
    >
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, { hint, error })}
        className={cn(controlClasses, "h-11 px-3", className)}
        {...props}
      />
    </Field>
  );
}

type TextareaProps = Omit<ComponentProps<"textarea">, "id"> &
  FieldProps & { id?: string; fieldClassName?: string };

export function Textarea({
  label,
  hideLabel,
  hint,
  error,
  id: idProp,
  className,
  fieldClassName,
  ...props
}: TextareaProps) {
  const generated = useId();
  const id = idProp ?? generated;
  return (
    <Field
      id={id}
      label={label}
      hideLabel={hideLabel}
      hint={hint}
      error={error}
      className={fieldClassName}
    >
      <textarea
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, { hint, error })}
        className={cn(controlClasses, "min-h-32 resize-y px-3 py-2.5 leading-relaxed", className)}
        {...props}
      />
    </Field>
  );
}

type SelectProps = Omit<ComponentProps<"select">, "id"> &
  FieldProps & { id?: string; fieldClassName?: string };

export function Select({
  label,
  hideLabel,
  hint,
  error,
  id: idProp,
  className,
  fieldClassName,
  children,
  ...props
}: SelectProps) {
  const generated = useId();
  const id = idProp ?? generated;
  return (
    <Field
      id={id}
      label={label}
      hideLabel={hideLabel}
      hint={hint}
      error={error}
      className={fieldClassName}
    >
      <select
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, { hint, error })}
        className={cn(controlClasses, "h-11 px-3", className)}
        {...props}
      >
        {children}
      </select>
    </Field>
  );
}
