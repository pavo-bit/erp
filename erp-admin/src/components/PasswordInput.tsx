"use client";

import { forwardRef, useEffect, useState, type InputHTMLAttributes } from "react";
import { Eye, EyeOff } from "lucide-react";

interface PasswordInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  buttonClassName?: string;
}

/**
 * A password input with a temporary visibility toggle.
 * Revealing the value lasts for five seconds, then the field is masked again.
 */
const PasswordInput = forwardRef<HTMLInputElement, PasswordInputProps>(
  function PasswordInput({ className = "", buttonClassName = "", disabled, ...inputProps }, ref) {
    const [isVisible, setIsVisible] = useState(false);

    useEffect(() => {
      if (!isVisible) return;

      const timeoutId = window.setTimeout(() => setIsVisible(false), 5000);
      return () => window.clearTimeout(timeoutId);
    }, [isVisible]);

    return (
      <div className="password-input-wrapper relative w-full">
        <input
          {...inputProps}
          ref={ref}
          disabled={disabled}
          type={isVisible ? "text" : "password"}
          className={className + " !pr-11"}
        />
        <button
          type="button"
          disabled={disabled}
          onClick={() => setIsVisible((visible) => !visible)}
          aria-label={isVisible ? "Hide password" : "Show password for 5 seconds"}
          aria-pressed={isVisible}
          title={isVisible ? "Hide password" : "Show password for 5 seconds"}
          className={"absolute right-2 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md bg-transparent text-slate-500 transition-colors hover:text-orange-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 disabled:cursor-not-allowed disabled:opacity-50 " + buttonClassName}
        >
          {isVisible ? <EyeOff size={17} strokeWidth={1.9} aria-hidden="true" /> : <Eye size={17} strokeWidth={1.9} aria-hidden="true" />}
        </button>
      </div>
    );
  }
);

PasswordInput.displayName = "PasswordInput";

export default PasswordInput;
