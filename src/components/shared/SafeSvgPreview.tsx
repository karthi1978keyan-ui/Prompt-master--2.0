import React, { useMemo } from 'react';
import { ImageOff } from 'lucide-react';
import { sanitizeSvg } from '../../utils/svgSanitizer';

interface SafeSvgPreviewProps {
  rawSvg: string;
  alt?: string;
  className?: string;
}

/**
 * Safely renders sanitized AI-generated SVG inside an isolated <img> context
 * (never inline DOM injection or dangerouslySetInnerHTML).
 */
export const SafeSvgPreview: React.FC<SafeSvgPreviewProps> = ({
  rawSvg,
  alt = 'Generated SVG artwork',
  className,
}) => {
  const result = useMemo(() => sanitizeSvg(rawSvg), [rawSvg]);

  if (!result.ok || !result.dataUrl) {
    return (
      <div
        className={`flex flex-col items-center justify-center rounded-xl border border-white/[0.08] bg-[#0B0F19] p-6 text-center ${className || ''}`}
      >
        <ImageOff className="h-6 w-6 text-slate-500" aria-hidden="true" />
        <p className="mt-2 text-xs font-medium text-slate-300">
          SVG preview blocked or invalid
        </p>
        {result.reason && (
          <p className="mt-1 text-[11px] text-slate-500">{result.reason}</p>
        )}
      </div>
    );
  }

  return (
    <div
      className={`overflow-hidden rounded-xl border border-white/[0.08] bg-[#0B0F19] p-3 ${className || ''}`}
    >
      <img
        src={result.dataUrl}
        alt={alt}
        referrerPolicy="no-referrer"
        className="mx-auto max-h-full w-auto max-w-full object-contain"
      />
    </div>
  );
};
