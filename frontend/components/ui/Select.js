import { cn } from "./cn";

export default function Select({ className, children, ...props }) {
  return (
    <select
      className={cn(
        "h-11 w-full rounded-xl border border-neutral-300/90 bg-white/95 px-3.5 text-sm outline-none transition duration-200 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10",
        className
      )}
      {...props}
    >
      {children}
    </select>
  );
}
