import type { PaymentStatus } from '../types/database'

export function formatINR(value: number | string | null | undefined): string {
  const num = Number(value ?? 0)
  if (Number.isNaN(num)) return '0.00'
  return num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

export function derivePaymentSummary(
  invoiceTotal: number | string,
  payments: { amount: number | string }[]
): { amountPaid: number; balanceDue: number; paymentStatus: PaymentStatus } {
  const total = Math.round(Number(invoiceTotal ?? 0) * 100) / 100
  const paid =
    Math.round(payments.reduce((sum, p) => sum + Number(p.amount ?? 0), 0) * 100) / 100
  const balance = Math.max(0, Math.round((total - paid) * 100) / 100)

  let paymentStatus: PaymentStatus = 'unpaid'
  if (total > 0 && balance <= 0) {
    paymentStatus = 'paid'
  } else if (paid > 0) {
    paymentStatus = 'partially_paid'
  }

  return { amountPaid: paid, balanceDue: balance, paymentStatus }
}

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
]

const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety']

function twoDigitsToWords(n: number): string {
  if (n === 0) return ''
  if (n < 20) return ONES[n]
  const t = Math.floor(n / 10)
  const o = n % 10
  return o > 0 ? `${TENS[t]} ${ONES[o]}` : TENS[t]
}

function threeDigitsToWords(n: number): string {
  const h = Math.floor(n / 100)
  const rem = n % 100
  const parts: string[] = []
  if (h > 0) parts.push(`${ONES[h]} Hundred`)
  if (rem > 0) parts.push(twoDigitsToWords(rem))
  return parts.join(' ')
}

function integerToIndianWords(n: number): string {
  if (n === 0) return 'Zero'
  const parts: string[] = []
  const crore = Math.floor(n / 10000000)
  let rem = n % 10000000
  const lakh = Math.floor(rem / 100000)
  rem %= 100000
  const thousand = Math.floor(rem / 1000)
  rem %= 1000

  if (crore > 0) parts.push(`${integerToIndianWords(crore)} Crore`)
  if (lakh > 0) parts.push(`${twoDigitsToWords(lakh)} Lakh`)
  if (thousand > 0) parts.push(`${twoDigitsToWords(thousand)} Thousand`)
  if (rem > 0) parts.push(threeDigitsToWords(rem))

  return parts.join(' ')
}

/**
 * Formats a database-calculated INR amount into Indian currency words.
 * Pure display formatter — does not perform financial calculations.
 */
export function amountToIndianWords(amount: number | string | null | undefined): string {
  const num = Number(amount ?? 0)
  if (Number.isNaN(num) || num < 0) return 'Zero Rupees Only'

  const roundedPaise = Math.round(num * 100)
  const rupees = Math.floor(roundedPaise / 100)
  const paise = roundedPaise % 100

  const rupeeWords = `${integerToIndianWords(rupees)} ${rupees === 1 ? 'Rupee' : 'Rupees'}`
  if (paise === 0) {
    return `${rupeeWords} Only`
  }

  const paiseWords = `${twoDigitsToWords(paise)} ${paise === 1 ? 'Paise' : 'Paise'}`
  return `${rupeeWords} and ${paiseWords} Only`
}
