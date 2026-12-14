import { describe, expect, it } from 'vitest'
import { compareLetters, freeLetters, isAdjudicatorLetter, letterNumber } from '@bis/shared'

describe('adjudicator letters', () => {
  it('carries on past Z and keeps the order', () => {
    const all = freeLetters([], 28)
    expect(all.slice(25)).toEqual(['Z', 'AA', 'AB'])
    expect([...all].reverse().sort(compareLetters)).toEqual(all)
    expect(letterNumber('AA')).toBe(letterNumber('Z') + 1)
    expect(freeLetters(['A', 'C'], 2)).toEqual(['B', 'D'])
    expect(isAdjudicatorLetter('AA')).toBe(true)
    expect(isAdjudicatorLetter('A1')).toBe(false)
  })
})
