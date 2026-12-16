import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';

interface CopySymbolButtonProps {
  text: string;
  label?: string;
  compact?: boolean;
  darkSurface?: boolean;
  className?: string;
}

export const CopySymbolButton: React.FC<CopySymbolButtonProps> = ({
  text,
  label,
  compact = false,
  darkSurface = false,
  className = '',
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      // Fallback via hidden textarea if clipboard API is restricted
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1400);
      } finally {
        document.body.removeChild(ta);
      }
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={`Copy ${text} for broker terminal`}
      className={`inline-flex items-center gap-1 rounded border transition-colors whitespace-nowrap shrink-0 ${
        compact ? 'px-2 py-1 sm:px-1.5 sm:py-0.5 text-[11px] min-h-[32px] sm:min-h-0' : 'px-3 py-1.5 sm:px-2.5 sm:py-1 text-xs min-h-[40px] sm:min-h-0'
      } ${
        copied
          ? darkSurface
            ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-300'
            : 'bg-emerald-50 border-emerald-300 text-emerald-700 dark:bg-emerald-500/15 dark:border-emerald-500/40 dark:text-emerald-300'
          : darkSurface
          ? 'bg-slate-800 border-slate-600 text-slate-100 hover:border-amber-400'
          : 'bg-slate-100 border-slate-300 text-slate-700 hover:border-slate-400 hover:text-slate-900 dark:bg-[#0b0f17] dark:border-slate-700 dark:text-slate-300 dark:hover:border-slate-500 dark:hover:text-white'
      } ${className}`}
    >
      {copied ? (
        <Check className={`w-3 h-3 ${darkSurface ? 'text-emerald-300' : 'text-emerald-600 dark:text-emerald-400'}`} />
      ) : (
        <Copy className="w-3 h-3" />
      )}
      <span>{copied ? 'Copied' : label ?? 'Copy'}</span>
    </button>
  );
};
