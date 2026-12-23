import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Act } from '../src/act.js'
import { strokes } from '../src/keys.js'
import { VERBS, conceal, help, parse, parseArgs, quote } from '../src/script.js'

const words = step => step.words.map(w => conceal(w.t))
const one = text => { const [step, ...more] = parse(text); assert.equal(more.length, 0); return [step.verb, ...words(step)] }
const wrong = (text, pattern) => assert.throws(() => Array.isArray(text) ? parseArgs(text) : parse(text), e => e.code === 2 && pattern.test(e.message), String(text))

test('one step per line, comments and a pasted command name are left out', () => {
  const steps = parse('# log in\nopen shop.example/login\n\n  agent_browser fill Email a@b.c   # the first field\n$ agent_browser click "Log in"\r\n')
  assert.deepEqual(steps.map(s => [s.verb, ...words(s)]), [['open', 'shop.example/login'], ['fill', 'Email', 'a@b.c'], ['click', 'Log in']])
})

test('quotes', () => {
  assert.deepEqual(one('fill "First name" "Ada Lovelace"'), ['fill', 'First name', 'Ada Lovelace'])
  assert.deepEqual(one(`fill Note don't panic`), ['fill', 'Note', `don't`, 'panic'])
  assert.deepEqual(one(`click 'It's here'`), ['click', `It's here`])
  assert.deepEqual(one(`click 'It'\\''s here'`), ['click', `It's here`])
  assert.deepEqual(one('fill Size 5" wide'), ['fill', 'Size', '5"', 'wide'])
  assert.deepEqual(one('fill Note "say \\"hi\\"\\nbye"'), ['fill', 'Note', 'say "hi"\nbye'])
  assert.deepEqual(one(`fill Note 'a\\nb'`), ['fill', 'Note', 'a\\nb'])
  assert.deepEqual(one('fill Path C:\\new\\table'), ['fill', 'Path', 'C:\\new\\table'])
  assert.deepEqual(one('fill Search ""'), ['fill', 'Search', ''])
  assert.deepEqual(one('fill Note "line one\nline two"'), ['fill', 'Note', 'line one\nline two'])
  assert.deepEqual(one('click #3'), ['click', '#3'])
})

test('a quote that is never closed does not swallow the next steps', () => {
  wrong('click "Save\nopen a.example', /line 1: the quote " is never closed/)
  wrong('click "Save\nfill Name "Ada"', /line 1: the quote is not closed on this line/)
})

test('$NAME is a secret, except in single quotes', () => {
  const [step] = parse('fill Password $SHOP_PASS')
  assert.equal(step.words[1].t, '\uE010SHOP_PASS\uE011')
  assert.equal(parse('fill A "x-${B}-y"')[0].words[1].t, 'x-\uE010B\uE011-y')
  for (const text of [`fill A 'pa$WORD'`, 'fill A "pa\\$WORD"', 'fill A pa\\$WORD']) assert.equal(parse(text)[0].words[1].t, 'pa$WORD', text)
  assert.deepEqual(one('fill Price $5.00'), ['fill', 'Price', '$5.00'])
  assert.equal(parseArgs(['fill', 'A', 'pa$WORD'])[0].words[1].t, 'pa$WORD')
})

test('flags', () => {
  const flags = text => parse(text)[0].flags
  assert.deepEqual(flags('click Save --near "Card 2" --expect Saved'), { near: 'Card 2', expect: 'Saved' })
  assert.deepEqual(flags('click Save --expect Order was saved --near Card 2'), { expect: 'Order was saved', near: 'Card 2' })
  assert.deepEqual(flags('click Save --near="Card 2"'), { near: 'Card 2' })
  assert.deepEqual(flags('wait Done --timeout 2m'), { timeout: 120 })
  assert.deepEqual(flags('wait Done --timeout 5000'), { timeout: 5 })
  assert.deepEqual(flags('look --max 900 --full'), { max: 900, full: true })
  assert.deepEqual(parseArgs(['click', 'Save', '--near', 'Card 2'])[0].flags, { near: 'Card 2' })
  assert.deepEqual(one('fill Args --verbose'), ['fill', 'Args', '--verbose'])
  assert.deepEqual(one('click -- --near'), ['click', '--near'])
  wrong('click Save --force', /there is no --force\. Flags: --near/)
  wrong('click Save --near', /--near needs a text/)
  wrong('look --max many', /--max needs a number, not "many"/)
})

test('javascript is taken as it was written', () => {
  assert.deepEqual(one(`js document.querySelectorAll("a[href^='/']").length // $x`), ['js', `document.querySelectorAll("a[href^='/']").length // $x`])
  assert.deepEqual(one(`js "document.title + '$HOME'"`), ['js', `document.title + '$HOME'`])
  assert.deepEqual(one('js @4 el => el.href'), ['js', '@4', 'el => el.href'])
  assert.deepEqual(parse(`js ['a', 'b'].join("it's")\nlook`).map(s => s.words[0]?.t), [`['a', 'b'].join("it's")`, undefined])
  assert.deepEqual(parseArgs(['js', '[..."ab"].map(x => x + "$")'])[0].words[0].t, '[..."ab"].map(x => x + "$")')
})

test('the words that agents guess', () => {
  for (const [said, verb] of [['goto a.example', 'open'], ['snapshot', 'look'], ['screenshot', 'shot'], ['select Size L', 'pick'], ['eval 1+1', 'js'], ['wait_for "x"', 'wait'], ['wait-for "x"', 'wait'], ['quit', 'stop'], ['Click Save', 'click'], ['get text', 'read'], ['get url', 'tabs']]) assert.equal(parse(said)[0].verb, verb, said)
  assert.deepEqual(one('accept "my answer"'), ['dialog', 'accept', 'my answer'])
  assert.deepEqual(one('drag Card A to Done'), ['drag', 'Card A', 'Done'])
  for (const [said, meant] of [
    ['clear First name', 'fill "First name" ""'], ['submit', 'press Enter'], ['submit Order', 'click Order'], ['url', 'tabs'], ['scrollintoview Terms', 'scroll Terms'], ['grep lamp', 'look lamp'],
    ['get text @3', 'read @3'], ['get value @e3', 'read @3'], ['find role link Docs', 'look Docs'], ['find text Docs', 'look Docs'], ['find role', 'look role'], ['fill @e5 @e6', 'fill @5 @e6'], ['drag @e1 @e2', 'drag @1 @2'],
    ['wait --text Docs', 'wait Docs'], ['wait --url /done --timeout 5', 'wait url /done --timeout 5'], ['wait --load idle', 'wait idle'], ['tab list', 'tabs'], ['tab close 2', 'close 2'],
    ['back 2', 'back\nback'], ['shot --full-page a.png', 'shot a.png --full'], ['read https://a.example/x price --max 90', 'open https://a.example/x\nread price --max 90'], ['snapshot localhost:3000', 'open localhost:3000\nlook'],
    ['forms', 'look fields'], ['snapshot -i -c', 'look controls'], ['look -i price', 'look price'], ['read --outline', 'read headings'],
  ]) assert.deepEqual(parse(said).map(s => [s.verb, words(s), s.flags]), parse(meant).map(s => [s.verb, words(s), s.flags]), said)
  assert.equal(parse('look links')[0].flags.only, 'links')
  assert.deepEqual(one('look "links"'), ['look', 'links'])
  assert.deepEqual(one('read shop.example'), ['read', 'shop.example'])
  assert.deepEqual(parse('press ctrl-a Shift-Tab -').map(words), [['ctrl-a', 'Shift-Tab', '-']])
})

test('keys', () => {
  for (const [said, meant] of [['ctrl-a', 'Control+A'], ['Shift-Tab', 'Shift+Tab'], ['ctrl-shift-k', 'Control+Shift+K'], ['Control+-', 'Control--']]) assert.deepEqual(strokes(said), strokes(meant), said)
  assert.equal(strokes('-')[0].key, '-')
})

test('what is wrong is said before anything runs', () => {
  wrong('clik Save', /there is no "clik"\. Did you mean: click X/)
  wrong('frobnicate', /agent_browser help/)
  wrong('cilck Save', /Did you mean: click X/)
  for (const said of ['list', 'status', 'new https://a.example']) wrong(said, /agent_browser help lists what there is/)
  wrong('cookies', /Use: js document\.cookie/)
  wrong('pdf a.pdf', /Use: shot page\.png --full/)
  wrong('click -x', /there is no -x\. Flags: --near/)
  wrong('wait 5 --fn x', /there is no --fn\. Flags/)
  wrong('open a.example\nfill Name', /line 2: fill needs more\. Use: fill X text/)
  wrong('press Entr', /Entr/)
  wrong('size big', /"big" is not a size\. Use: size 390x844/)
  wrong('dialog maybe', /dialog accept, or dialog dismiss/)
  wrong('tab two', /"two" is not a tab/)
  wrong('drag a b c', /drag needs two names/)
  wrong('back now', /back takes less/)
  wrong(['click'], /click needs more\. Use: click X/)
})

test('a whole script may also come as one argument', () => {
  assert.deepEqual(parseArgs(['open a.example\nclick Save']).map(s => s.verb), ['open', 'click'])
  assert.deepEqual(words(parseArgs(['click', 'Sign in'])[0]), ['Sign in'])
})

test('what `steps` prints is read back the same', () => {
  for (const text of ['Ada', 'Ada Lovelace', `it's`, 'say "hi"', 'a\nb', 'cost $5', `a"b'c`, 'C:\\new', '--near', '', '#1', 'a # b', '@4', 'x $HOME "y"']) {
    assert.equal(parse('fill X ' + quote(text))[0].words[1].t, text, quote(text))
  }
  assert.equal(quote('\uE010PASSWORD\uE011'), '$PASSWORD')
})

test('every verb has help that fits on a screen', () => {
  assert.ok(help().length < 1400, `${help().length} characters`)
  for (const verb of Object.keys(VERBS)) assert.ok(help(verb).length < 700, verb)
  assert.throws(() => help('clik'), /Did you mean: click X/)
})

test('a step may take as long as it says', async t => {
  let limit
  t.mock.method(AbortSignal, 'timeout', ms => { limit = ms; return new AbortController().signal })
  for (const [line, least] of [['look', 60], ['wait 90s', 150], ['wait 2m', 180], ['wait Paid --timeout 300', 360]]) {
    await new Act({ played: [] }, parse(line)[0], { secrets: {}, signal: new AbortController().signal }).run(async () => {})
    assert.equal(limit, least * 1000, line)
  }
})
