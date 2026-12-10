import { useMemo } from 'react';

interface QrCodeSvgProps {
  value: string;
  size?: number;
  label?: string;
}

export function QrCodeSvg({ value, size = 180, label }: QrCodeSvgProps) {
  const modules = useMemo(() => {
    const dim = 25;
    const grid: boolean[][] = Array.from({ length: dim }, () => Array(dim).fill(false));

    const drawFinder = (r0: number, c0: number) => {
      for (let r = 0; r < 7; r += 1) {
        for (let c = 0; c < 7; c += 1) {
          const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
          const isCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          grid[r0 + r][c0 + c] = isBorder || isCenter;
        }
      }
    };

    drawFinder(0, 0);
    drawFinder(0, dim - 7);
    drawFinder(dim - 7, 0);

    // Timing patterns
    for (let i = 8; i < dim - 8; i += 1) {
      grid[6][i] = i % 2 === 0;
      grid[i][6] = i % 2 === 0;
    }

    // Deterministic data matrix from payload
    let hash = 2166136261;
    for (let i = 0; i < value.length; i += 1) {
      hash ^= value.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }

    for (let r = 0; r < dim; r += 1) {
      for (let c = 0; c < dim; c += 1) {
        const inTopLeft = r < 8 && c < 8;
        const inTopRight = r < 8 && c >= dim - 8;
        const inBottomLeft = r >= dim - 8 && c < 8;
        const isTiming = r === 6 || c === 6;
        if (inTopLeft || inTopRight || inBottomLeft || isTiming) continue;

        const charCode = value.charCodeAt((r * dim + c) % Math.max(1, value.length));
        hash ^= (r * 31 + c * 17 + charCode) >>> 0;
        hash = Math.imul(hash, 16777619) >>> 0;
        grid[r][c] = (hash & 1) === 1;
      }
    }
    return grid;
  }, [value]);

  return (
    <div className="inline-flex flex-col items-center gap-2 p-4 bg-white rounded-2xl border border-slate-200 shadow-sm">
      <svg
        width={size}
        height={size}
        viewBox="0 0 25 25"
        role="img"
        aria-label={label || `Code QR ${value}`}
        className="block"
      >
        <rect width="25" height="25" fill="#FFFFFF" />
        {modules.map((row, r) =>
          row.map((active, c) =>
            active ? (
              <rect
                key={`${r}-${c}`}
                x={c}
                y={r}
                width={1}
                height={1}
                fill={r >= 10 && r <= 14 && c >= 10 && c <= 14 ? '#0057FF' : '#07142E'}
              />
            ) : null
          )
        )}
      </svg>
      {label && (
        <span className="font-mono text-xs text-slate-600 tabular-nums truncate max-w-[200px]">
          {label}
        </span>
      )}
    </div>
  );
}
