import React, { useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import scannerSource from '../../python/nifty_916_scanner.py?raw';
import requirementsSource from '../../python/requirements.txt?raw';

export const PythonSourcePanel: React.FC = () => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(scannerSource);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const downloadFile = (content: string, filename: string) => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Fyers Switchover Instructions */}
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800/80 rounded-lg p-5">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800/80">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 font-display">
              Modular Python Scanner &amp; Fyers API v3 Integration Guide
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
              Decoupled DataProvider architecture: run TrialDataProvider immediately, then swap to FyersDataProvider without changing any strategy rules.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md bg-slate-100 text-slate-800 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Copy Python'}</span>
            </button>
            <button
              type="button"
              onClick={() => downloadFile(requirementsSource, 'requirements.txt')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md bg-slate-100 text-slate-800 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>requirements.txt</span>
            </button>
            <button
              type="button"
              onClick={() => downloadFile(scannerSource, 'nifty_916_scanner.py')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-amber-500 text-slate-950 hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download nifty_916_scanner.py</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-4 text-xs">
          <div>
            <p className="font-semibold text-slate-900 dark:text-slate-200 mb-1">01. Run Trial Mode Locally</p>
            <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
              Install dependencies with <code className="font-mono text-amber-700 dark:text-amber-300">pip install -r requirements.txt</code> and run <code className="font-mono text-amber-700 dark:text-amber-300">python nifty_916_scanner.py</code>. It streams the 09:15–09:45 simulation and writes <code className="font-mono text-slate-900 dark:text-slate-200">trial_trades.csv</code>.
            </p>
          </div>
          <div>
            <p className="font-semibold text-slate-900 dark:text-slate-200 mb-1">02. Paste Fyers API v3 Credentials</p>
            <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
              At the bottom of the script (<code className="font-mono text-slate-900 dark:text-slate-200">__main__</code>), replace <code className="font-mono text-amber-700 dark:text-amber-300">FYERS_CLIENT_ID</code> (e.g. <code className="font-mono text-slate-700 dark:text-slate-300">ABCD12345-100</code>) and <code className="font-mono text-amber-700 dark:text-amber-300">FYERS_ACCESS_TOKEN</code>, then switch <code className="font-mono text-amber-700 dark:text-amber-300">MODE = &quot;FYERS&quot;</code>.
            </p>
          </div>
          <div>
            <p className="font-semibold text-slate-900 dark:text-slate-200 mb-1">03. Architecture Classes</p>
            <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
              Includes <code className="font-mono text-slate-900 dark:text-slate-200">DataProvider</code> (ABC), <code className="font-mono text-slate-900 dark:text-slate-200">TrialDataProvider</code> (with CSV/yfinance support), <code className="font-mono text-slate-900 dark:text-slate-200">FyersDataProvider</code> (REST + <code className="font-mono text-slate-900 dark:text-slate-200">FyersDataSocket</code>), <code className="font-mono text-slate-900 dark:text-slate-200">Strategy916Scanner</code>, and <code className="font-mono text-slate-900 dark:text-slate-200">AlertManager</code>.
            </p>
          </div>
        </div>
      </div>

      {/* Full Source Code Viewer */}
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800/80 rounded-lg overflow-hidden">
        <div className="flex items-center justify-between px-4 py-2.5 bg-slate-100 dark:bg-[#0b0f17] border-b border-slate-200 dark:border-slate-800 text-xs font-mono text-slate-600 dark:text-slate-400">
          <span>python/nifty_916_scanner.py</span>
          <span>{scannerSource.split('\n').length} lines · Python 3.10+</span>
        </div>
        <pre className="p-4 overflow-x-auto text-xs font-mono leading-relaxed text-slate-800 dark:text-slate-200 max-h-[580px]">
          <code>{scannerSource}</code>
        </pre>
      </div>
    </div>
  );
};
