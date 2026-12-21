import type { InputHTMLAttributes } from "react";

type MoneyInputProps = InputHTMLAttributes<HTMLInputElement> & {
  wrapperClassName?: string;
};

export function MoneyInput({ className = "", wrapperClassName = "", ...props }: MoneyInputProps) {
  return (
    <div className={`relative ${wrapperClassName}`}>
      <span aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 z-10 -translate-y-1/2 select-none text-sm font-bold text-[#777777]">$</span>
      <input {...props} type="number" className={`field pl-8 ${className}`} />
    </div>
  );
}
