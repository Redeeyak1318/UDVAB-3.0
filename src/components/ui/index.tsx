import type { ComponentProps, ReactNode } from "react";
import { LoaderCircle } from "lucide-react";

export function Button({ type = "button", className = "", ...props }: ComponentProps<"button">) {
  return <button type={type} className={`button ${className}`} {...props} />;
}

export function IndustrialStripes() {
  return <span aria-hidden="true" className="stripes"><i /><i /><i /></span>;
}

export function SectionHeading({ children }: { children: ReactNode }) {
  return <h2 className="flex flex-wrap items-center gap-4">{children}<IndustrialStripes /></h2>;
}

export function Badge({ children }: { children: ReactNode }) {
  return <span className="badge technical">{children}</span>;
}

export function Divider() {
  return <hr className="border-line" />;
}

type Label = { label: string };

export function TextInput({ label, ...props }: Label & ComponentProps<"input">) {
  return <label className="field">{label}<input {...props} /></label>;
}

export function TextArea({ label, ...props }: Label & ComponentProps<"textarea">) {
  return <label className="field">{label}<textarea rows={4} {...props} /></label>;
}

export function Select({ label, ...props }: Label & ComponentProps<"select">) {
  return <label className="field">{label}<select {...props} /></label>;
}

export function LoadingIndicator({ label = "Loading" }: { label?: string }) {
  return (
    <span role="status" className="technical inline-flex items-center gap-2">
      <LoaderCircle aria-hidden="true" className="motion-safe:animate-spin" size={20} />
      {label}
    </span>
  );
}
