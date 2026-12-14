// Adjudicator letters run like spreadsheet columns: A to Z, then AA, AB and so on

export const isAdjudicatorLetter = (letter: string) => /^[A-Z]{1,3}$/.test(letter)

// Shorter first, so B comes before AA
export const compareLetters = (a: string, b: string) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0)

// A is 1, Z is 26, AA is 27
export const letterNumber = (letter: string) => [...letter].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0)

function letterAt(n: number): string {
  let out = ''
  for (; n > 0; n = Math.floor((n - 1) / 26)) out = String.fromCharCode(65 + ((n - 1) % 26)) + out
  return out
}

// The first letters nobody holds
export function freeLetters(taken: Iterable<string>, count = 26): string[] {
  const held = new Set(taken)
  const free: string[] = []
  for (let n = 1; free.length < count; n++) if (!held.has(letterAt(n))) free.push(letterAt(n))
  return free
}
