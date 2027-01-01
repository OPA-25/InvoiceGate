import React, { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Info } from 'lucide-react';

export function InfoTooltip({ text }) {
  const btnRef = useRef(null);
  const [coords, setCoords] = useState(null);

  const show = () => {
    if (!btnRef.current) return;
    const rect = btnRef.current.getBoundingClientRect();
    const tooltipWidth = 240;
    const left = Math.min(
      Math.max(12, rect.left + rect.width / 2 - tooltipWidth / 2),
      window.innerWidth - tooltipWidth - 12
    );
    setCoords({
      top: rect.bottom + 6,
      left,
    });
  };

  const hide = () => setCoords(null);

  return (
    <span className="inline-flex items-center ml-1 align-middle">
      <button
        ref={btnRef}
        type="button"
        onMouseEnter={show}
        onMouseLeave={hide}
        onFocus={show}
        onBlur={hide}
        aria-label={text}
        className="text-[#737373] hover:text-[#171717] dark:text-[#A1A1AA] dark:hover:text-[#EAEAEA] focus:outline-none"
      >
        <Info className="w-3.5 h-3.5" />
      </button>
      {coords &&
        createPortal(
          <div
            role="tooltip"
            style={{ top: coords.top, left: coords.left, width: 240 }}
            className="fixed z-[9999] pointer-events-none rounded-md border border-[#E5E5E0] dark:border-[#3A3A3A] bg-white dark:bg-[#252525] px-3 py-2 text-[11px] font-normal leading-relaxed text-[#171717] dark:text-[#EAEAEA] shadow-md normal-case text-left whitespace-normal"
          >
            {text}
          </div>,
          document.body
        )}
    </span>
  );
}
