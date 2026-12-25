// Scratch file for testing the replay. Safe to delete.

export interface Item {
  name: string
  price: number
  quantity: number
}

export function subtotal(items: readonly Item[]): number {
  let sum = 0
  for (const item of items) {
    sum += item.price * item.quantity
  }
  return sum
}

export function findItem(items: readonly Item[], name: string): Item | undefined {
  return items.find((item) => item.name === name)
}

export function count(items: readonly Item[]): number {
  return items.reduce((n, item) => n + item.quantity, 0)
}

export function discount(amount: number, percent: number): number {
  const clamped = Math.max(0, Math.min(percent, 100))
  return amount * (clamped / 100)
}

export function formatPrice(amount: number): string {
  return `$${amount.toFixed(2)}`
}

export function total(items: readonly Item[], percentOff = 0): string {
  const sum = subtotal(items)
  return formatPrice(sum - discount(sum, percentOff))
}
