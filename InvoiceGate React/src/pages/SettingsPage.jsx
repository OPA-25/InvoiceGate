import React, { useEffect, useState } from 'react';
import { Sun, Moon, AlertCircle, CheckCircle2 } from 'lucide-react';
import { systemApi, extractErrorMessage } from '../services/api';
import { useTheme } from '../context/ThemeContext';
import { formatFileSize } from '../utils/format';

export function SettingsPage() {
  const { theme, setTheme } = useTheme();
  const [status, setStatus] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    systemApi
      .getStatus()
      .then(setStatus)
      .catch((err) => setError(extractErrorMessage(err)));
  }, []);

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">Settings</h2>
        <p className="text-sm text-[#525252] dark:text-[#A1A1AA]">
          Appearance preferences and read-only backend configuration status.
        </p>
      </div>

      {/* Appearance */}
      <div className="ig-card p-5 space-y-4">
        <div>
          <h3 className="text-sm font-semibold">Appearance</h3>
          <p className="text-xs text-[#525252] dark:text-[#A1A1AA] mt-0.5">
            Choose between a warm light interface and a pure neutral dark interface. Saved automatically in localStorage.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setTheme('light')}
            className={`p-4 rounded-md border text-left transition-colors ${
              theme === 'light'
                ? 'border-[#1F6F4A] bg-[#F2F7F4] dark:bg-[#19261F]'
                : 'border-[#E5E5E0] dark:border-[#333333] hover:bg-[#F7F7F5] dark:hover:bg-[#252525]'
            }`}
          >
            <div className="flex items-center gap-2 text-sm font-medium">
              <Sun className="w-4 h-4" />
              Light Mode
            </div>
            <p className="mt-1 text-xs text-[#525252] dark:text-[#A1A1AA]">
              Warm off-white canvas with crisp white panels.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setTheme('dark')}
            className={`p-4 rounded-md border text-left transition-colors ${
              theme === 'dark'
                ? 'border-[#3D9970] bg-[#19261F]'
                : 'border-[#E5E5E0] dark:border-[#333333] hover:bg-[#F7F7F5] dark:hover:bg-[#252525]'
            }`}
          >
            <div className="flex items-center gap-2 text-sm font-medium">
              <Moon className="w-4 h-4" />
              Dark Mode
            </div>
            <p className="mt-1 text-xs text-[#525252] dark:text-[#A1A1AA]">
              Neutral charcoal surfaces (#121212 / #1E1E1E) with no blue tint.
            </p>
          </button>
        </div>
      </div>

      {/* Backend Configuration Status */}
      <div className="ig-card p-5 space-y-4">
        <div>
          <h3 className="text-sm font-semibold">Backend &amp; AI Configuration</h3>
          <p className="text-xs text-[#525252] dark:text-[#A1A1AA] mt-0.5">
            Secrets like <code className="font-mono">GEMINI_API_KEY</code> stay strictly in server environment variables and are never sent to the browser.
          </p>
        </div>

        {error && (
          <div className="rounded-md border border-[#F3CCC9] dark:border-[#522A28] bg-[#FCECEB] dark:bg-[#331B1A] p-3 flex items-center gap-2 text-xs text-[#9E2118] dark:text-[#F09A93]">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {status && (
          <div className="divide-y divide-[#EFEFEA] dark:divide-[#2A2A2A] text-sm">
            <Row label="Application" value={`${status.appName} — ${status.tagline}`} />
            <Row
              label="Gemini AI API Key"
              value={
                status.geminiConfigured ? (
                  <span className="inline-flex items-center gap-1.5 text-[#17593A] dark:text-[#7AD1A5] text-xs font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Configured ({status.geminiModel})
                  </span>
                ) : (
                  <span className="text-[#9A5B13] dark:text-[#F0B96B] text-xs font-medium">
                    Not set — running in explicit Demo Heuristic mode
                  </span>
                )
              }
            />
            <Row label="OCR Enabled" value={status.ocrEnabled ? `Yes (${status.tesseractPath})` : 'Disabled'} />
            <Row label="Amount Tolerance" value={`±${status.amountTolerance}`} />
            <Row
              label="Low Confidence Threshold"
              value={`${Math.round(Number(status.lowConfidenceThreshold) * 100)}%`}
            />
            <Row label="Max Upload File Size" value={formatFileSize(status.maxFileSizeBytes)} />
          </div>
        )}
      </div>
    </div>
  );
}

function Row({ label, value }) {
  return (
    <div className="py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-xs">
      <span className="text-[#737373] dark:text-[#A1A1AA]">{label}</span>
      <span className="font-medium text-[#171717] dark:text-[#EAEAEA]">{value}</span>
    </div>
  );
}
