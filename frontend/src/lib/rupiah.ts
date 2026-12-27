const amountThousandPattern = /\B(?=(\d{3})+(?!\d))/g;

function groupAmountDigits(digits: string): string {
  return digits.replace(amountThousandPattern, ".");
}

export interface ParsedRupiahInput {
  /** Canonical decimal string sent to the API, e.g. "1250000.50". */
  value: string;
  /** Rupiah display without the "Rp" prefix, e.g. "1.250.000,50". */
  display: string;
}

/**
 * Formats typed text into a Rupiah display ("1.250.000,50") and the canonical
 * decimal string the API expects ("1250000.50"). Dots group thousands and a
 * comma is the decimal separator; a lone dot followed by at most two digits is
 * also accepted as decimal so pasted "1250.50" still works. Pasted text with
 * "Rp" prefixes or spaces is accepted because non-numeric characters are ignored.
 */
export function parseRupiahInput(text: string): ParsedRupiahInput {
  const cleaned = text.replace(/[^\d.,]/g, "");
  const lastComma = cleaned.lastIndexOf(",");
  const lastDot = cleaned.lastIndexOf(".");
  let integerText = cleaned;
  let fraction = "";
  let hasDecimalSeparator = false;

  if (lastComma !== -1) {
    // Indonesian format: the comma is always the decimal separator.
    integerText = cleaned.slice(0, lastComma);
    fraction = cleaned.slice(lastComma + 1).replace(/\D/g, "").slice(0, 2);
    hasDecimalSeparator = true;
  } else if (lastDot !== -1) {
    const tail = cleaned.slice(lastDot + 1);
    // A dot followed by at most two digits is decimal; three or more group thousands.
    if (tail.length <= 2) {
      integerText = cleaned.slice(0, lastDot);
      fraction = tail;
      hasDecimalSeparator = true;
    }
  }

  const whole = integerText.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
  const wholeDigits = whole || (hasDecimalSeparator ? "0" : "");
  return {
    value: `${wholeDigits}${fraction ? `.${fraction}` : ""}`,
    display: `${groupAmountDigits(wholeDigits)}${hasDecimalSeparator ? `,${fraction}` : ""}`,
  };
}
