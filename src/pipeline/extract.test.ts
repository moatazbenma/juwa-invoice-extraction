import { expect, test, vi } from 'vitest'
import { extractFields } from './extract'
import { askGemini } from './ocr'

vi.mock('./ocr', () => ({ askGemini: vi.fn() }))

test('invalid answer: one more try, then an error', async () => {
  vi.mocked(askGemini).mockResolvedValue('not JSON')
  await expect(extractFields('text')).rejects.toThrow('invalid fields twice')
  expect(askGemini).toHaveBeenCalledTimes(2)
})
