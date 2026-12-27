"use client";

import { forwardRef, useEffect, useRef, useState } from "react";
import { parseRupiahInput } from "@/lib/rupiah";
import { Input } from "./form";

interface RupiahInputProps {
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  name?: string;
  id?: string;
  disabled?: boolean;
  placeholder?: string;
  "aria-label"?: string;
}

/**
 * Controlled Rupiah amount input. Shows the formatted nominal ("Rp 1.250.000,50")
 * while exposing the canonical decimal value ("1250000.50") to the form.
 */
export const RupiahInput = forwardRef<HTMLInputElement, RupiahInputProps>(
  function RupiahInput(
    { value, onChange, onBlur, name, id, disabled, placeholder = "0", "aria-label": ariaLabel },
    ref,
  ) {
    // Keep the grouped text locally: the canonical value drops the trailing
    // separator while the user is still typing the decimals.
    const [display, setDisplay] = useState(() => parseRupiahInput(value).display);
    const lastValue = useRef(value);

    useEffect(() => {
      if (value === lastValue.current) return;
      lastValue.current = value;
      setDisplay(parseRupiahInput(value).display);
    }, [value]);

    return (
      <div className="relative">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-sm font-semibold text-muted"
        >
          Rp
        </span>
        <Input
          ref={ref}
          id={id}
          name={name}
          value={display}
          onChange={(event) => {
            const parsed = parseRupiahInput(event.target.value);
            lastValue.current = parsed.value;
            setDisplay(parsed.display);
            onChange(parsed.value);
          }}
          onBlur={() => {
            setDisplay((current) => current.replace(/,$/, ""));
            onBlur?.();
          }}
          inputMode="decimal"
          placeholder={placeholder}
          disabled={disabled}
          className="pl-10 tabular-nums"
          aria-label={ariaLabel}
        />
      </div>
    );
  },
);
