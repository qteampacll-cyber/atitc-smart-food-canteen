import { useEffect, useRef } from 'react';
import JsBarcode from 'jsbarcode';

interface BarcodeViewProps {
  value: string;
  height?: number;
  width?: number;
  displayValue?: boolean;
  className?: string;
}

export function BarcodeView({ value, height = 74, width = 2, displayValue = true, className = '' }: BarcodeViewProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    if (!svgRef.current || !value) return;
    try {
      JsBarcode(svgRef.current, value, {
        format: 'CODE128',
        lineColor: '#0f172a',
        background: '#ffffff',
        width,
        height,
        displayValue,
        fontSize: 13,
        font: 'JetBrains Mono, monospace',
        margin: 10,
      });
    } catch {
      // Invalid barcode characters ignored gracefully
    }
  }, [value, height, width, displayValue]);

  return (
    <div className={`inline-flex items-center justify-center rounded-lg bg-white border border-slate-200 p-2 ${className}`}>
      <svg ref={svgRef} aria-label={`Barcode ${value}`} />
    </div>
  );
}
