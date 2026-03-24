import { cn } from "./cn";

export function Card({ className, children, ...props }) {
  return (
    <div className={cn("rounded-[1.4rem] border border-[var(--border-soft)] bg-white/88 shadow-[var(--shadow-soft)] backdrop-blur-sm", className)} {...props}>
      {children}
    </div>
  );
}

export function CardHeader({ className, children, ...props }) {
  return (
    <div className={cn("px-5 py-4 border-b border-neutral-200/70", className)} {...props}>
      {children}
    </div>
  );
}

export function CardTitle({ className, children, ...props }) {
  return (
    <h2 className={cn("text-base font-semibold", className)} {...props}>
      {children}
    </h2>
  );
}

export function CardContent({ className, children, ...props }) {
  return (
    <div className={cn("px-5 py-4", className)} {...props}>
      {children}
    </div>
  );
}
