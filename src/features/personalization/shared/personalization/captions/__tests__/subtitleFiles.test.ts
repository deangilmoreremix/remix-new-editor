import { describe, expect, it } from 'vitest'
import { cuesToSrtFile, cuesToVttFile, formatSubtitleTime, parseSubtitleFile, parseSubtitleTime } from '../subtitleFiles'
import { cuesFromText, normalizeCues, parseSubtitles, type CaptionCue } from '../../preview/captions'

const SRT = `1
00:00:01,000 --> 00:00:03,500
Hello brave new world

2
00:00:04,000 --> 00:00:06,250
Second line
wraps here
`

describe('parseSubtitleTime', () => {
  it('reads comma or period milliseconds, one to three digits, and optional hours', () => {
    expect(parseSubtitleTime('00:00:01,000')).toBe(1)
    expect(parseSubtitleTime('00:00:01.500')).toBe(1.5)
    expect(parseSubtitleTime('01:02.5')).toBeCloseTo(62.5, 6)
    expect(parseSubtitleTime('1:02:03.004')).toBeCloseTo(3723.004, 6)
    expect(parseSubtitleTime('00:00:07')).toBe(7)
    expect(parseSubtitleTime('banana')).toBeNull()
    expect(parseSubtitleTime('00:99:00,000')).not.toBeNull() // hours given, so 99 minutes is odd but readable
    expect(parseSubtitleTime('99:00.000')).toBeNull() // no hours: minutes must be < 60
  })
})

describe('parseSubtitleFile', () => {
  it('reads plain SRT and joins wrapped lines with a space', () => {
    const cues = parseSubtitleFile(SRT)
    expect(cues.map((c) => [c.start, c.end, c.text])).toEqual([[1, 3.5, 'Hello brave new world'], [4, 6.25, 'Second line wraps here']])
  })
  it('survives a byte-order mark, CRLF and old Mac CR line ends', () => {
    const crlf = `\uFEFF${SRT.replace(/\n/g, '\r\n')}`
    const cr = SRT.replace(/\n/g, '\r')
    expect(parseSubtitleFile(crlf)).toHaveLength(2)
    expect(parseSubtitleFile(crlf)[0].text).toBe('Hello brave new world')
    expect(parseSubtitleFile(cr)).toHaveLength(2)
  })
  it('reads WebVTT: header, NOTE/STYLE blocks, named ids, hour-less times, cue settings', () => {
    const vtt = `\uFEFFWEBVTT - a title

NOTE this is a comment
spanning lines

STYLE
::cue { color: red }

intro
00:01.000 --> 00:02.500 align:start position:10%
<v Alice>Hello <i>there</i> &amp; welcome

00:03.000 --> 00:04.000
{\\an8}Top line
`
    const cues = parseSubtitleFile(vtt)
    expect(cues.map((c) => c.text)).toEqual(['Hello there & welcome', 'Top line'])
    expect(cues[0]).toMatchObject({ start: 1, end: 2.5 })
  })
  it('keeps WebVTT inline timestamps as exact word times', () => {
    const [cue] = parseSubtitleFile('WEBVTT\n\n00:00:01.000 --> 00:00:03.000\nHello <00:00:01.500>brave <00:00:02.250>world\n')
    expect(cue.text).toBe('Hello brave world')
    expect(cue.words).toEqual([{ text: 'Hello', start: 1, end: 1.5 }, { text: 'brave', start: 1.5, end: 2.25 }, { text: 'world', start: 2.25, end: 3 }])
  })
  it('skips junk instead of throwing: no text, bad times, end before start, no arrow', () => {
    const junk = `1\n00:00:01,000 --> 00:00:02,000\n\n\n2\nnot a time --> 00:00:03,000\nx\n\n3\n00:00:05,000 --> 00:00:04,000\nbackwards\n\njust some prose\n\n4\n00:00:06,000 --> 00:00:07,000\nkept\n`
    expect(parseSubtitleFile(junk).map((c) => c.text)).toEqual(['kept'])
    expect(parseSubtitleFile('')).toEqual([])
    expect(parseSubtitleFile(undefined as never)).toEqual([])
  })
  it('keeps right-to-left text and its direction marks intact', () => {
    const [cue] = parseSubtitleFile('1\n00:00:00,000 --> 00:00:02,000\nمرحبا بالعالم &rlm;\n')
    expect(cue.text.startsWith('مرحبا بالعالم')).toBe(true)
  })
})

describe('writing and reading back', () => {
  const cues: CaptionCue[] = normalizeCues([
    { id: 'a', start: 0.5, end: 2.123, text: 'Hello brave world' },
    { id: 'b', start: 3, end: 3661.5, text: 'One hour, one minute & more <tags>' },
  ])
  it('SRT round-trips text and times to the millisecond', () => {
    const back = parseSubtitles(cuesToSrtFile(cues))
    expect(back.map((c) => [c.start, c.end, c.text])).toEqual(cues.map((c) => [c.start, c.end, c.text.replace(/<[^>]+>/g, '').trim()]))
  })
  it('WebVTT round-trips, escaping & and < so they come back as written', () => {
    const vtt = cuesToVttFile(cues)
    expect(vtt.startsWith('WEBVTT\n\n')).toBe(true)
    expect(vtt).toContain('00:00:00.500 --> 00:00:02.123')
    expect(vtt).toContain('&amp; more &lt;tags&gt;')
    expect(parseSubtitleFile(vtt).map((c) => c.text)).toEqual(cues.map((c) => c.text))
  })
  it('WebVTT with word times writes inline timestamps and reads them back as the same words', () => {
    const timed = normalizeCues([{ id: 'w', start: 1, end: 3, text: 'Hello brave world', words: [{ text: 'Hello', start: 1, end: 1.5 }, { text: 'brave', start: 1.5, end: 2.25 }, { text: 'world', start: 2.25, end: 3 }] }])
    expect(timed[0].words).toHaveLength(3)
    const vtt = cuesToVttFile(timed, { words: true })
    expect(vtt).toContain('Hello <00:00:01.500>brave <00:00:02.250>world')
    const [back] = parseSubtitles(vtt)
    expect(back.words).toEqual(timed[0].words)
    // without the option the plain text is written
    expect(cuesToVttFile(timed)).toContain('\nHello brave world\n')
  })
  it('formats times from whole milliseconds, never 1000 ms', () => {
    expect(formatSubtitleTime(1.9996, ',')).toBe('00:00:02,000')
    expect(formatSubtitleTime(3723.004, '.')).toBe('01:02:03.004')
    expect(formatSubtitleTime(-4, ',')).toBe('00:00:00,000')
  })
  it('cuesFromText takes subtitles when they are there and a script otherwise', () => {
    expect(cuesFromText(SRT, 10)).toHaveLength(2)
    expect(cuesFromText('Just a short plain script to spread over the video.', 6).length).toBeGreaterThan(0)
  })
})
