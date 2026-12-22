import { useRef, type ComponentProps, type ReactNode } from "react";
import { X } from "lucide-react";
import "./controls.css";

export function Button({
  busy,
  children,
  ...props
}: ComponentProps<"button"> & { busy?: boolean }) {
  return (
    <button
      type="button"
      {...props}
      className="ng-action"
      disabled={busy || props.disabled}
      aria-busy={busy}
    >
      {children}
    </button>
  );
}

export function Field({
  id,
  label,
  hint,
  children,
  ...props
}: ComponentProps<"input"> & {
  id: string;
  label: string;
  hint?: string;
}) {
  return (
    <div className="ng-field">
      <label htmlFor={id}>{label}</label>
      <div>
        <input
          id={id}
          aria-describedby={hint ? id + "-hint" : undefined}
          {...props}
        />
        {children}
      </div>
      {hint && <small id={id + "-hint"}>{hint}</small>}
    </div>
  );
}

export function Notice({
  children,
  error = false,
}: {
  children: ReactNode;
  error?: boolean;
}) {
  return (
    <div className="ng-message" role={error ? "alert" : "status"}>
      {children}
    </div>
  );
}

export function HelpDialog({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        className="ng-link"
        type="button"
        onClick={() => ref.current?.showModal()}
      >
        {title}
      </button>
      <dialog className="ng-dialog" ref={ref} aria-label={title}>
        <button
          type="button"
          aria-label="Close"
          onClick={() => ref.current?.close()}
        >
          <X />
        </button>
        <h2>{title}</h2>
        {children}
      </dialog>
    </>
  );
}

export function Register({
  caption,
  children,
}: {
  caption: string;
  children: ReactNode;
}) {
  return (
    <div
      className="ng-register"
      tabIndex={0}
      role="region"
      aria-label={caption}
    >
      <table>
        <caption>{caption}</caption>
        {children}
      </table>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="ng-empty">{children}</p>;
}
