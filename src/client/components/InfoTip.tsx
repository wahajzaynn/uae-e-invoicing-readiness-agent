import React, { useEffect, useRef, useState } from "react";
import { HelpCircle } from "lucide-react";
import { FIELD_HELP } from "../glossary";

interface InfoTipProps {
  helpKey: string;
}

export function InfoTip({ helpKey }: InfoTipProps) {
  const help = FIELD_HELP[helpKey];
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!help) return null;

  return (
    <span ref={wrapRef} className="relative inline-flex items-center align-middle ml-1.5">
      <button
        type="button"
        aria-label={`Help: ${help.title}`}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        className="text-[#64748B] hover:text-[#1D4ED8] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] rounded-full cursor-pointer transition-colors"
      >
        <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
      </button>
      {open && (
        <span
          role="tooltip"
          className="absolute z-40 bottom-full left-1/2 -translate-x-1/2 mb-2 w-64 p-3 rounded-lg bg-[#0F172A] text-white text-xs leading-relaxed shadow-lg pointer-events-none"
        >
          <span className="block font-semibold text-white mb-1">{help.title}</span>
          <span className="block text-[#CBD5E1]">{help.body}</span>
          {help.example && (
            <span className="block mt-1.5 pt-1.5 border-t border-[#1E293B] text-[#93C5FD] font-mono text-[11px]">
              Example: {help.example}
            </span>
          )}
        </span>
      )}
    </span>
  );
}
