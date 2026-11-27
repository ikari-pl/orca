import { describe, expect, it } from 'vitest'
import { VIBE_SESSION_HISTORY } from './vibe-session-history'

describe('Vibe resume args', () => {
  const parse = VIBE_SESSION_HISTORY.parseResumeArgs

  it('resumes the session a --resume value names', () => {
    expect(parse(['vibe', '--resume', 'bac026e6-ea3c-4848-bd9a-1a09d03f9d62'])).toEqual({
      target: 'bac026e6-ea3c-4848-bd9a-1a09d03f9d62'
    })
  })

  it('reads an inline --resume=<id> and treats an empty one as the picker', () => {
    expect(parse(['vibe', '--resume=bac026e6'])).toEqual({ target: 'bac026e6' })
    expect(parse(['vibe', '--resume='])).toEqual({ target: null })
  })

  it('treats a bare --resume as the picker, not the following flag', () => {
    expect(parse(['vibe', '--resume'])).toEqual({ target: null })
    expect(parse(['vibe', '--resume', '--workdir', '/tmp'])).toEqual({ target: null })
  })

  it('finds no resume in a plain launch', () => {
    expect(parse(['vibe', 'fix the bug'])).toBeNull()
  })
})
