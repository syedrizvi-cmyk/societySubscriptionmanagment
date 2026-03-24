import { cn } from "./cn";

export function Table({ className, children, ...props }) {
  return (
    <div className={cn("overflow-x-auto rounded-[1.2rem]", className)} {...props}>
      <table className="min-w-full text-sm">{children}</table>
    </div>
  );
}

export function THead({ children }) {
  return <thead className="bg-neutral-50/90 text-neutral-600">{children}</thead>;
}

export function TH({ className, children }) {
  return <th className={cn("px-4 py-3 text-left font-medium", className)}>{children}</th>;
}

export function TBody({ children }) {
  return <tbody className="divide-y divide-neutral-200">{children}</tbody>;
}

export function TR({ className, children }) {
  return <tr className={cn("transition-colors hover:bg-neutral-50/80", className)}>{children}</tr>;
}

export function TD({ className, children, ...props }) {
  return (
    <td className={cn("px-4 py-3 text-neutral-800", className)} {...props}>
      {children}
    </td>
  );
}
