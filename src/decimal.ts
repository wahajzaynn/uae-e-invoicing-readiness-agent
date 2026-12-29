/**
 * Minimal exact base-10 decimal arithmetic using BigInt so invoice totals
 * match Python's Decimal precision without floating-point rounding drift.
 */

export interface Dec {
  readonly unscaled: bigint;
  readonly scale: number;
}

const DECIMAL_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)$/;

export function isValidDecimalString(raw: string): boolean {
  return DECIMAL_RE.test(raw.trim());
}

export function parseDecimal(value: string | number): Dec {
  const s = String(value).trim();
  if (!DECIMAL_RE.test(s)) {
    throw new Error(`Invalid decimal value: ${value}`);
  }
  const negative = s.startsWith("-");
  const unsigned = s.startsWith("-") || s.startsWith("+") ? s.slice(1) : s;
  const dotIdx = unsigned.indexOf(".");
  if (dotIdx === -1) {
    const u = BigInt(unsigned || "0");
    return { unscaled: negative ? -u : u, scale: 0 };
  }
  const intPart = unsigned.slice(0, dotIdx) || "0";
  const fracPart = unsigned.slice(dotIdx + 1);
  const u = BigInt(intPart + fracPart);
  return { unscaled: negative ? -u : u, scale: fracPart.length };
}

function pow10(n: number): bigint {
  return 10n ** BigInt(n);
}

export function addDec(a: Dec, b: Dec): Dec {
  if (a.scale === b.scale) {
    return { unscaled: a.unscaled + b.unscaled, scale: a.scale };
  }
  if (a.scale > b.scale) {
    return { unscaled: a.unscaled + b.unscaled * pow10(a.scale - b.scale), scale: a.scale };
  }
  return { unscaled: a.unscaled * pow10(b.scale - a.scale) + b.unscaled, scale: b.scale };
}

export function subDec(a: Dec, b: Dec): Dec {
  return addDec(a, { unscaled: -b.unscaled, scale: b.scale });
}

export function mulDec(a: Dec, b: Dec): Dec {
  return { unscaled: a.unscaled * b.unscaled, scale: a.scale + b.scale };
}

export function divBy100(a: Dec): Dec {
  return { unscaled: a.unscaled, scale: a.scale + 2 };
}

export function absDec(a: Dec): Dec {
  return a.unscaled < 0n ? { unscaled: -a.unscaled, scale: a.scale } : a;
}

export function cmpDec(a: Dec, b: Dec): number {
  const maxScale = Math.max(a.scale, b.scale);
  const av = a.unscaled * pow10(maxScale - a.scale);
  const bv = b.unscaled * pow10(maxScale - b.scale);
  if (av < bv) return -1;
  if (av > bv) return 1;
  return 0;
}

/**
 * Formats a decimal to exactly 2 fractional digits using half-to-even rounding,
 * matching Python's `f"{value:.2f}"`.
 */
export function formatMoney(a: Dec): string {
  const neg = a.unscaled < 0n;
  let mag = neg ? -a.unscaled : a.unscaled;

  if (a.scale < 2) {
    mag *= pow10(2 - a.scale);
  } else if (a.scale > 2) {
    const factor = pow10(a.scale - 2);
    const quotient = mag / factor;
    const remainder = mag % factor;
    const twiceRem = remainder * 2n;
    if (twiceRem > factor) {
      mag = quotient + 1n;
    } else if (twiceRem === factor) {
      mag = quotient % 2n === 0n ? quotient : quotient + 1n;
    } else {
      mag = quotient;
    }
  }

  const isZero = mag === 0n;
  const intPart = mag / 100n;
  const fracPart = String(mag % 100n).padStart(2, "0");
  return `${neg && !isZero ? "-" : ""}${intPart}.${fracPart}`;
}
