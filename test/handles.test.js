// @12 is a promise: it stays with its thing, or it means nothing any more. It never means another one.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { button, did, fails, has, hasNot, last, on, site, works } from './steps.js'

const count = () => site.saved('did').length
const handle = (page, row, name) => new RegExp(`${row}[^\\n]*?(@\\d+)\\[${name}\\]`).exec(page)[1]
const numbered = (page, name) => new RegExp(`(@\\d+)\\[${name}\\]`).exec(page)[1]

// A list that keeps its rows, and only writes other words into them when one of them goes.
const kept = (cells, ...all) => `${did}<table id=list></table><script>
  const all = ${JSON.stringify(all)}, button = name => '<button onclick="act(this, this.innerText)">' + name + '</button>'
  const draw = () => { while (list.rows.length > all.length) list.deleteRow(-1); all.forEach((r, i) => {
    const tr = list.rows[i] || list.insertRow(), row = ${cells}
    if (tr.cells.length) row.forEach((html, j) => { if (!html.includes('<button')) tr.cells[j].textContent = html }); else tr.innerHTML = row.map(html => '<td>' + html + '</td>').join('') }) }
  const act = (el, name) => { const i = el.closest('tr').rowIndex; did(name + ' ' + all[i].join(' ')); if (name === 'More') all[i][2]++; else all.splice(i, 1); draw() }
  draw()</script>`

test('a number goes where its row goes', async () => {
  const page = await works(on(kept("[r[0], button('Archive')]", ['Ann, Invoice'], ['Bob, Lunch'], ['Cem, Holiday']))), ann = handle(page, 'Ann', 'Archive')
  await works(`js "all.unshift(['Eve, Hello']); draw()"\nclick ${ann}`)
  assert.equal(last('did'), 'Archive Ann, Invoice')
  has(await fails(`click ${ann}`), `${ann} is another one now. It was, and is:`, 'Ann, Invoice', 'Bob, Lunch')
  assert.equal(last('did'), 'Archive Ann, Invoice')
})

test('on another page the old numbers mean nothing', async () => {
  await works(on(`${did}<h1>Item 1</h1>${button('Delete')}`))
  const item = numbered(await works('look --full'), 'Delete'), from = count()
  await works(on(`${did}<h1>Item 2</h1>${button('Delete')}`))
  has(await fails(`click ${item}`), 'is not on the page any more')
  assert.equal(count(), from)
})

test('rows that only a number tells apart are not mistaken for each other', async () => {
  const page = await works(on(kept("[r[0], r[1], button('Refund')]", ['1042', 'Paid'], ['1043', 'Paid'], ['1044', 'Paid'], ['1045', 'Open']))), [first, second] = ['1042', '1043'].map(n => handle(page, n, 'Refund'))
  await works(`click ${first}\nclick ${second}`)
  assert.deepEqual(site.saved('did').slice(-2), ['Refund 1042 Paid', 'Refund 1043 Paid'])
  has(await fails(`click ${first}`), `${first} is another one now`, '1042 | Paid', '1044 | Paid')
  for (const [cells, word, gone, there] of [["[r[0], r[1], button('Book')]", 'Book', ['10:00', 'Dr. Miller'], ['10:30', 'Dr. Miller']], ["[r[0], r[1], button('Buy')]", 'Buy', ['Tea', '4.50 €'], ['Tea', '5.50 €']], ["[r[0], r[1], button('Open')]", 'Open', ['Room 11', 'Free'], ['Room 12', 'Free']]]) {
    const slots = await works(on(kept(cells, gone, there, [there[0], 'Closed']))), old = handle(slots, gone.join(' \\| '), word), from = count()
    has(await fails(`js "all.shift(); draw()"\nclick ${old}`), `${old} is another one now`, gone.join(' | '), there.join(' | '))
    assert.equal(count(), from)
  }
})

test('what a step does to the numbers in its row is no surprise', async () => {
  const page = await works(on(kept("[r[0], r[1], String(r[2]), button('More'), button('Remove')]", ['1042', 'Tea', 1], ['1043', 'Tea', 2], ['1044', 'Tea', 3]))), [more, remove] = ['More', 'Remove'].map(name => handle(page, '1042', name))
  await works(`click ${more}\nclick ${more}\nclick ${remove}`)
  assert.equal(last('did'), 'Remove 1042 Tea 3')
  const next = handle(await works('look --full'), '1043', 'Remove')
  has(await fails(`click ${next}\nclick ${next}`), `${next} is another one now`)
  assert.equal(last('did'), 'Remove 1043 Tea 2')
})

test('the button of a form stays what it is while the form is filled', async () => {
  const form = tag => `${did}<h1>Tour</h1><${tag} id=f><label>Name <input id=who></label> <div><button type=button onclick="n.textContent++; sum.textContent = 'Total: ' + n.textContent * 22">More</button> <b id=n>2</b></div>
    <p id=sum></p><p id=wrong></p><button onclick="event.preventDefault(); if (who.value) did(who.value + ' ' + n.textContent); else wrong.textContent = 'Please enter your name.'">Book</button></${tag}>`
  for (const tag of ['form', 'div']) {
    let page = await works(on(form(tag)))
    const book = numbered(page, 'Book'), more = numbered(page, 'More')
    has(await works(`click ${book}`), '+ Please enter your name.')
    await works(`fill Name Ann\nclick ${book}`)
    assert.equal(last('did'), 'Ann 2')
    has(await works(`click ${more}`), '+ Total: 66')
    await works(`click ${book}`)
    assert.equal(last('did'), 'Ann 3')
    page = await works(on(form(tag)))
    await works(`fill Name Bob\nclick ${numbered(page, 'More')}\nclick ${numbered(page, 'Book')}`)
    assert.equal(last('did'), 'Bob 3')
  }
})

test('more of a list, or another tab over the same button, changes nothing', async () => {
  const list = `${did}<div id=log><p>Entry a</p></div><button id=b onclick="log.insertAdjacentHTML('beforeend', '<p>Entry ' + 'bcdef'[log.children.length - 1] + '</p>'); did('More ' + log.children.length)">Load more</button>`
  const more = numbered(await works(on(list)), 'Load more')
  await works(`click ${more}\nclick ${more}\nclick ${more}`)
  assert.equal(last('did'), 'More 4')
  const plans = `${did}<h1>Plans</h1><div role=tablist><button role=tab onclick="price.textContent = '20 euro a month'">Monthly</button> <button role=tab onclick="price.textContent = '200 euro a year'">Yearly</button></div>
    <p id=price>200 euro a year</p><button onclick="did('Subscribe ' + price.textContent)">Subscribe</button>`
  const page = await works(on(plans))
  await works(`click ${numbered(page, 'Monthly')}\nclick ${numbered(page, 'Subscribe')}`)
  assert.equal(last('did'), 'Subscribe 20 euro a month')
})

test('a button under other words is another button', async () => {
  const from = count()
  const page = (what, html) => `${did}${html}<button onclick="did('${what}')">Approve</button>`
  for (const [html, change, ...both] of [
    ['<h1>Queue</h1><p id=what>Pay Ann 20</p>', "what.textContent = 'Pay Eve 9000'", 'Pay Ann 20', 'Pay Eve 9000'],
    ['<h1 id=what>Order 1042</h1><p>Paid</p>', "what.textContent = 'Order 1043'", 'Order 1042', 'Order 1043'],
    ['<h1>Queue</h1><p id=what>Room 11, Mr. Brown</p>', "what.textContent = 'Room 11, Mrs. White'", 'Mr. Brown', 'Mrs. White']
  ]) {
    const approve = numbered(await works(on(page('Approve', html))), 'Approve')
    has(await fails(`js "${change}"\nclick ${approve}`), `${approve} is another one now`, ...both)
    // Told what it is now, it can be used.
    const now = numbered(await works('look --full'), 'Approve')
    await works(`click ${now}`)
  }
  assert.equal(count(), from + 3)
})

test('tools that go from row to row are only used where they were seen', async () => {
  const chat = `${did}${['Ann', 'Bob', 'Eve'].map(who => `<div onclick="this.append(tools)"><p>${who} says hello</p><a href="#${who}">Open ${who}</a></div>`).join('')}<span id=tools><button onclick="event.stopPropagation(); did('Delete ' + this.closest('div').innerText.split(' ')[0])">Delete</button></span>
    <script>document.querySelectorAll('div')[1].append(tools)</script>`
  for (const html of [chat, chat.replaceAll('<p>', '<b>').replaceAll('</p>', '</b> ')]) {
    const old = numbered(await works(on(html)), 'Delete'), from = count()
    has(await fails(`click "Open Eve"\nclick ${old}`), `${old} is another one now`)
    assert.equal(count(), from)
    // Whatever moved it, the number that is printed now is the one to use.
    const now = numbered(await works('click "Open Ann"'), 'Delete')
    await works(`click ${now}`)
    assert.equal(last('did'), 'Delete Ann')
  }
})

test('the 14th of another month is another day', async () => {
  const month = `${did}<h2 id=what>January 2027</h2><button onclick="n++; draw()">Next</button><table id=days></table><script>
    let n = 0
    const draw = () => { const first = new Date(2027, n, 1), lead = first.getDay(), long = new Date(2027, n + 1, 0).getDate()
      what.textContent = ['January', 'February', 'March'][n] + ' 2027'
      for (let i = 0; i < 42; i++) { const tr = days.rows[i / 7 | 0] || days.insertRow(), td = tr.cells[i % 7] || tr.insertCell(), day = i - lead + 1
        td.innerHTML ||= '<button onclick="did(what.textContent + this.textContent)"></button>'
        td.firstChild.textContent = day; td.firstChild.hidden = day < 1 || day > long } }
    draw()</script>`
  const page = await works(on(month)), day = numbered(page, '14'), from = count()
  hasNot(await fails(`click Next\nclick ${day}`), 'clicked ' + day)
  // February and March of 2027 begin on the same day: the same element, the same name.
  const march = numbered(await works('look --full'), '14')
  has(await fails(`js "n++; draw()"\nclick ${march}`), `${march} is another one now`, 'February 2027', 'March 2027')
  assert.equal(count(), from)
  await works(`click ${numbered(await works('look --full'), '14')}`)
  assert.equal(last('did'), 'March 202714')
})

test('things that say the same are not mixed up when one of them goes', async () => {
  const twins = `${did}<ul id=list>${['one', 'two', 'three'].map(n => `<li>Copy <button onclick="did('${n}')">Drop</button></li>`).join('')}</ul>`
  const page = await works(on(twins)), all = [...page.matchAll(/(@\d+)\[Drop\]/g)].map(m => m[1])
  await works(`click ${all[1]}`)
  assert.equal(last('did'), 'two')
  await works('js list.firstChild.remove()')
  const from = count()
  await works(`click ${all[2]}`)
  assert.equal(last('did'), 'three')
  await fails(`click ${all[0]}`)
  assert.equal(count(), from + 1)
})

test('copies of a file, and backups of another age, are not the same thing', async () => {
  const files = [1, 2, 3].map(n => [`photo (${n}).jpg`, '2 MB']), second = handle(await works(on(kept("[r[0], r[1], button('Delete')]", ...files))), 'photo \\(2\\).jpg', 'Delete')
  await works(`js "all.push(all.shift()); draw()"\nclick ${second}`)
  assert.equal(last('did'), 'Delete photo (2).jpg 2 MB')
  const page = await works(on(kept("[r[0], r[1], button('Restore')]", ...['2', '8', '14'].map(h => ['Full backup', h + ' hours ago'])))), young = handle(page, ' 2 hours ago', 'Restore'), from = count()
  await fails(`js "['just now', '3 hours ago', '9 hours ago'].forEach((age, i) => { all[i][1] = age }); draw()"\nclick ${young}`)
  assert.equal(count(), from)
})

test('a row that gets another name, table or flight by itself is another row', async () => {
  const others = [['Lamp', 'Cem Kaya', 'Blue room', 'Open'], ['Desk', 'Dana Wolf', 'Green room', 'Open']], cells = "[...r, button('Take')]"
  for (const [was, is] of [
    [['09:30', 'Ben Falk', 'Red room', 'Open'], ['09:30', 'Tom Hart', 'Red room', 'Open']], [['Table 4', 'Ben Falk', 'Red room', 'Open'], ['Table 9', 'Ben Falk', 'Red room', 'Open']],
    [['LH 123', 'Rome', 'Gate A', 'On time'], ['LH 456', 'Rome', 'Gate A', 'On time']], [['USB cable 1 m', 'Black', 'Shelf', '$5'], ['USB cable 2 m', 'Black', 'Shelf', '$7']],
  ]) {
    const old = handle(await works(on(kept(cells, was, ...others))), was[0], 'Take'), from = count()
    has(await fails(`js "all[0] = ${JSON.stringify(is).replaceAll('"', "'")}; draw()"\nclick ${old}`), `${old} is another one now`, was[0], is[0])
    assert.equal(count(), from)
  }
  // What a thing is at the moment may change.
  for (const [was, is] of [[['Pump', 'Open', 'Hall', '4 left'], ['Pump', 'Closed', 'Hall', '3 left']], [['Pump', 'CPU 45%', 'Hall', '$40'], ['Pump', 'CPU 51%', 'Hall', '$45']], [['Pump', 'Pending', 'Hall', 'Late'], ['Pump', 'Delivered', 'Hall', '2 of 9']]]) {
    await works(`js "all[0] = ${JSON.stringify(is).replaceAll('"', "'")}; draw()"\nclick ${handle(await works(on(kept(cells, was, ...others))), 'Pump', 'Take')}`)
    assert.equal(last('did'), `Take ${is.join(' ')}`)
  }
  const card = await works(on(`${did}<h1>Offers</h1><div><h2>Approve transfer</h2><p id=what>$40 to account 881-22</p>${button('Accept')}</div>`)), from = count()
  has(await fails(`js "what.textContent = '$900 to account 345-19'"\nclick ${numbered(card, 'Accept')}`), 'is another one now')
  assert.equal(count(), from)
})
