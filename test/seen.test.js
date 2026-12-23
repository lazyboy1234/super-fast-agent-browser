// What a person sees and can use on a page is in the view, and what the view offers does work.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { button, did, fails, has, hasNot, it, last, on, site, works } from './steps.js'

const NOTE = '/note.html'
const picture = (alt, more = '') => `<img alt="${alt}" width=80 height=40 ${more} src='data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"/>'>`
const component = (name, inside) => `<script>customElements.define('${name}', class extends HTMLElement { constructor() { super(); this.attachShadow({ mode: 'open' }).innerHTML = \`${inside}\` } })</script>`

// ------------------------------------------------------------------ a thing in another thing
test('a box that can be clicked does not swallow the field in it', async () => {
  const card = (inside, more = '') => `<div style="cursor: pointer; width: 500px; padding: 4px" ${more}>${inside}</div>`
  const page = [
    card('<label for=a>Search one</label> <input id=a>'), card('<input id=b aria-label="Search two">', 'onclick="0"'),
    card('<input type=radio name=g id=once><label for=once>Support once</label>'),
    card('<input type=radio name=g id=monthly><label for=monthly>Support monthly from fifteen dollars a month<ul><li>Far fewer asks for support</li><li>Ad-free reading on every device you own</li></ul></label>'),
    card('<label><input type=checkbox id=gift>Gift wrap</label>', 'onclick="0"'),
    card('<select id=size aria-label=Size><option>Small<option>Large</select>'), card('<input type=file aria-label=Photo>'), card('<textarea id=letter aria-label="Your letter"></textarea>'),
  ].join('')
  has(await works(on(page)), /^ @\d+ Search one=""$/m, /^ @\d+ Search two=""$/m, /^ @\d+\( \) Support once$/m, /^ @\d+\( \) .*Support monthly from .* \| Ad-free/m,
    /^ @\d+\[ \] Gift wrap$/m, /^ @\d+ Size="Small" \{Small, Large\}$/m, /^ @\d+ Photo \(file\)=""$/m, /^ @\d+ Your letter=""$/m)
  await works('fill "Search one" lamp\nfill "Search two" rug\ncheck "Support monthly"\ncheck "Gift wrap"\npick Size Large\nfill "Your letter" Hello')
  has(await works('js [a.value, b.value, once.checked, monthly.checked, gift.checked, size.value, letter.value].join()'), 'lamp,rug,false,true,true,Large,Hello')
})

test('a link or a button around a tick keeps both', async () => {
  const page = `<a href=${NOTE} style="display: block"><input type=checkbox id=one aria-label="Select row one"> Invoice 1041 | <b>Open</b></a>
    <div role=button tabindex=0><input type=checkbox id=dark> <label for=dark>Dark mode</label></div>`
  has(await works(on(page)), /^ @\d+ @\d+\[ \] Select row one .*Invoice 1041/m, /@\d+\[ \] Dark mode/)
  await works('check "Select row one"\ncheck "Dark mode"')
  has(await works('js [one.checked, dark.checked].join()'), 'true,true')
  await works('click "Invoice 1041"')
  has(await works('js location.pathname'), NOTE)
})

test('the older kind of dropdown, a box around a field, has its name and says if it is open', async () => {
  const page = `<div role=combobox aria-label=City aria-expanded=false><input id=city></div><p id=l>Country</p><div role=combobox aria-labelledby=l aria-expanded=true><input value=Norway></div>`
  has(await works(on(page)), /@\d+ City=""\(closed\)/, /@\d+ Country="Norway"\(open\)/)
  has(await works('fill City Oslo\njs city.value'), ' Oslo')
})

test('labels of a button, of a bar and of a part the site made itself are read', async () => {
  const page = `<label for=b>Delivery country</label> <button id=b>Norway</button><p><label for=p>Upload progress</label> <progress id=p value=.3></progress></p>
    <script>customElements.define('x-stars', class extends HTMLElement { static formAssociated = true })</script><label for=x>Your rating</label> <x-stars id=x></x-stars>`
  has(await works(on(page)), /Delivery country @\d+\[Norway\]/, 'Upload progress', 'Your rating')
})

test('a switch or a box made of a button has the name of its label', async () => {
  const page = `<style>[aria-checked] { min-width: 40px; height: 20px } .row { display: flex; justify-content: space-between }</style>
    <script>const flip = b => { const now = b.getAttribute('aria-checked') !== 'true'; b.setAttribute('aria-checked', now); if (b.textContent.trim() === 'Off') b.textContent = 'On' }</script>
    <div class=row><div><label for=mail>Marketing mails</label><p>News about lamps.</p></div><button id=mail role=switch aria-checked=false onclick="flip(this)"><span></span></button></div>
    <div class=row><label for=wifi>Wifi</label><button id=wifi role=switch aria-checked=false onclick="flip(this)">Off</button></div>
    <p><button id=terms role=checkbox aria-checked=false value=on onclick="flip(this)"></button> <label for=terms>I accept the <a href=${NOTE}>terms</a></label></p>
    <p><label><button id=daily role=checkbox aria-checked=true><i aria-hidden=true>check</i></button> Every day</label></p>
    <div role=radiogroup aria-label=Plan><button id=free role=radio aria-checked=true></button><label for=free>Free</label> <button id=team role=radio aria-checked=false onclick="flip(this)"></button><label for=team>Team</label></div>
    <p><label for=small>Small</label> <button id=small role=radio aria-checked=false>Small, 2 GB of memory</button></p>
    <h3 id=place>Location</h3><button role=switch aria-checked=false aria-labelledby=place>Hidden</button>
    <p><label for=room>Room</label> <button id=room role=tab>Attic</button></p>
    <script>customElements.define('x-switch', class extends HTMLElement { static formAssociated = true })</script><label for=own>Newsletter</label> <x-switch id=own role=switch aria-checked=false style="display: inline-block; width: 40px"></x-switch>`
  const out = await works(on(page))
  has(out, /^ @\d+\[ \] Marketing mails \| News about lamps\.$/m, /^ @\d+\[ \] Wifi \| Off$/m, /^ @\d+\[ \] I accept the @\d+ terms$/m, /^ @\d+\[x\] Every day$/m, /^ @\d+\(o\) Free @\d+\( \) Team$/m,
    /^ @\d+\( \) Small, 2 GB of memory$/m, /^ @\d+\[ \] Location \| Hidden$/m, /^ Room @\d+\[Attic\]$/m, /^ Newsletter @\d+\[ \]/m)
  has(await works('check "Marketing mails"\ncheck Wifi\ncheck "I accept the terms"\npick Plan Team\ncheck "Every day"'), /ticked @\d+\[x\] "Marketing mails"/, /@\d+\[x\] Wifi \| On/, /"Every day" was ticked already/)
  has(await works('js [mail, wifi, terms, team].map(b => b.ariaChecked).join()'), 'true,true,true,true')
})

test('a price or a number alone says what it belongs to', async () => {
  const page = `<a href=${NOTE}>${picture('Red lamp with a long cable')}<p>€ 45,00</p></a> <button aria-label="Like this video"><svg width=20 height=20><circle cx=10 cy=10 r=9 /></svg> 8.5K</button> <a href=${NOTE}?2>${picture('Lamp shade')}<p>Lamp shade</p></a>`
  const out = await works(on(page))
  has(out, '€ 45,00 (Red lamp with a long cable)\n', '[8.5K (Like this video)]\n', /^ @\d+ Lamp shade$/m)
  assert.equal(out.match(/Lamp shade/g).length, 1, out)
  has(await works('click "Like this video"'), 'clicked')
})

test('an arrow drawn beside its label can be clicked', async () => {
  const page = `<style>label { display: block; width: 300px; margin-left: 40px } label::before { content: '>'; position: absolute; margin-left: -20px } a { display: block } input { display: none }</style>
    <input type=checkbox id=tree><label for=tree><a href=${NOTE}>Getting started</a></label>`
  const [, arrow] = /(@\d+)\[ \]/.exec(await works(on(page)))
  has(await works(`click ${arrow}\njs tree.checked`), ' true')
})

// ------------------------------------------------------------------ drawn or not
test('what is drawn in an unusual place is read', async () => {
  const page = `<style>body { height: 0; overflow: hidden auto }</style><p>In a body without height</p>
    <div style="height: 0; overflow: hidden"><p style="position: fixed; top: 300px">Your cart is open</p><p>Folded away</p></div>
    <section style="content-visibility: auto; contain-intrinsic-size: 0 3000px"><p style="position: fixed; bottom: 0">Held by its section</p><p style="height: 2900px">Long part</p></section>`
  const out = await works(on(page))
  has(out, 'In a body without height', 'Your cart is open', 'Held by its section')
  hasNot(out, 'Folded away')
})

test('a drawer that waits outside the window is shown once it comes in', async () => {
  const page = `<a id=skip style="position: absolute; left: -9999px">Skip to content</a><div id=drawer style="position: fixed; left: -300px; top: 0; width: 280px"><a href=${NOTE}>Settings</a></div>
    <button onclick="drawer.style.left = 0" style="margin: 100px 0 0 300px">Menu</button><main id=main>Text</main><script>skip.href = location.href + '#main'</script>`
  hasNot(await works(on(page)), 'Settings', 'Skip to content')
  has(await works('click Menu'), /\+.*Settings/)
})

test('words kept from screen readers are read in their label', async () => {
  const page = `<h2 aria-label="Rain comes to the north"><span aria-hidden=true>Rain comes</span> <span aria-hidden=true>to the north</span></h2>
    <a href=${NOTE} aria-label="Read the story"><span aria-hidden=true>Read the</span> <span aria-hidden=true>story</span></a>
    <p>Lamp <span aria-label="4.5 out of 5 stars"><i style="display: inline-block; width: 80px; height: 16px; background: gold"></i></span></p>`
  has(await works(on(page)), '## Rain comes to the north', /@\d+ Read the story/, 'Lamp (4.5 out of 5 stars)')
})

test('a code block is read whole', async () => {
  const page = `${component('my-code', 'let b = 2')}<pre>let a = 1\n<my-code></my-code>\n<span style="display: block; margin-top: 4000px; content-visibility: auto">let c = 3</span></pre>`
  has(await works(on(page, 'read')), 'let a = 1', 'let b = 2', 'let c = 3')
  const bars = `<pre><code>let d = 4</code><div><span>javascript</span><button>copy</button></div></pre>
    <pre>let e = 5 <button style="float: right">copy</button></pre>
    <pre><code>let f = <button style="display: inline">six</button>()</code></pre>`
  const out = await works(on(bars, 'read'))
  has(out, 'let d = 4', 'let e = 5', 'let f = six()')
  hasNot(out, 'javascript', 'copy')
})

test('a letter in a text box that the site made itself is read whole', async () => {
  const letter = `<p>Dear Ada,</p><p>${'the lamps have come. '.repeat(20)}</p><p>Yours, Bob</p>`
  const page = on(`<div role=textbox contenteditable=true aria-label=Message>${letter}</div>`, 'read')
  has(await works(page), 'Message', 'Dear Ada,', 'Yours, Bob')
})

test('an entry of a menu or a list with a link or a button in it is one thing', async () => {
  const entry = (role, name, more = '') => `<li role=${role} ${more}><a href="${NOTE}?${name}">${name}</a></li>`
  const page = `<ul role=menu>${entry('menuitem', 'Rename')}<li role=menuitem aria-disabled=true><button onclick="document.title = 'Archived'">Archive</button></li><li role=menuitem tabindex=0>Print</li></ul>
    <ul role=listbox aria-label=Towns>${entry('option', 'Paris', 'aria-selected=true')}${entry('option', 'Rome')}<li role=option><a href=${NOTE}>Oslo</a> <button>Remove</button></li></ul>
    <ul role=tree><li role=treeitem aria-expanded=false><a href=${NOTE}>Lamps</a></li></ul>`
  const out = await works(on(page))
  has(out, /^ @\d+ Rename$/m, /^ @\d+\[Archive\]\(disabled\)$/m, /^ @\d+ Print$/m, /^ @\d+ Paris\(current\)$/m, /^ @\d+ Rome$/m, /@\d+ Oslo @\d+\[Remove\]/, /^ @\d+ Lamps\(closed\)$/m)
  has(await works('click Rename\njs location.search'), '?Rename')
  has(await works(on(page, 'click option Rome\njs location.search')), '?Rome')
  const search = `<input role=combobox aria-label=Search id=q><ul role=listbox id=found hidden><li role=option onclick="q.value = 'Lisbon'; found.hidden = true"><a href="#">Lisbon</a></li><li role=option><a href="#">Lima</a></li></ul><script>q.onfocus = () => { found.hidden = false }</script>`
  has(await works(on(search, 'pick Search Lisbon')), 'picked', 'Search="Lisbon"')
})

test('a half-ticked box is shown as one, and is ticked and emptied', async () => {
  const page = `<label><input type=checkbox id=all>All rows</label><p><button id=mail role=checkbox aria-checked=mixed>All mails</button></p><p><label><input type=checkbox id=half checked>Some files</label></p>
    <script>all.indeterminate = half.indeterminate = true; mail.onclick = () => mail.setAttribute('aria-checked', mail.getAttribute('aria-checked') !== 'true')</script>`
  const state = 'js [all.checked, all.indeterminate, mail.ariaChecked, half.checked, half.indeterminate].join()'
  has(await works(on(page)), /@\d+\[-\] All rows/, /@\d+\[-\] All mails/, /@\d+\[-\] Some files/)
  has(await works('check "All rows"\ncheck "All mails"\ncheck "Some files"\n' + state), /ticked @\d+\[x\] "All rows"/, 'true,false,true,true,false')
  has(await works(on(page, 'uncheck "All rows"\nuncheck "All mails"\nuncheck "Some files"\n' + state)), /unticked @\d+\[ \] "All rows"/, 'false,false,false,false,false')
  has(await works(on(page, 'click "All rows"')), /clicked @\d+\[x\] "All rows"/)
})

// ------------------------------------------------------------------ rows
test('a table keeps its rows in one of several boxes that are built alike', async () => {
  const row = inside => `<div class=row><div class=col>${inside}</div></div>`, line = (tag, ...cells) => `<tr>${cells.map(c => `<${tag}>${c}</${tag}>`).join('')}</tr>`
  const grid = `<div role=table>${['Item Price', 'Lamp 30', 'Rug 40'].map(r => `<div role=row>${r.split(' ').map(c => `<span role=cell>${c}</span> `).join('')}</div>`).join('')}</div>`
  const page = row('<p>Show 10 entries</p>') + row(`<table>${line('th', 'Name', 'City', 'Total')}${line('td', 'Ada', 'Paris', '10')}${line('td', 'Bob', 'Rome', '<button>Pay</button>')}</table>`) + row(grid) + row('<h2>Install</h2><pre>one\ntwo</pre>')
  const rows = [/^ Name \| City \| Total$/m, /^ Ada \| Paris \| 10$/m, /^ Item \| Price$/m, /^ Lamp \| 30$/m, /^ ## Install$/m]
  has(await works(on(page)), ...rows, /^ Bob \| Rome \| @\d+\[Pay\]$/m)
  has(await works('read'), ...rows, /^ one\n two$/m)
  const card = (name, price) => `<div class=box><h3>${name}</h3><p>${price}</p><table><tr><td>In stock</td></tr></table><button>Buy</button></div>`
  has(await works(on(card('Lamp', '$30') + card('Rug', '$40') + card('Desk', '$90'))), /^ .*Lamp \| \$30 \| In stock \| @\d+\[Buy\]$/m)
})

test('a row of a grid keeps cells that stand in a box of their own', async () => {
  const cell = text => `<span role=gridcell style="display: inline-block; width: 90px">${text}</span>`
  const row = (...cells) => `<div role=row><div role=presentation>${cells.slice(0, 1).map(cell).join('')}</div><div>${cells.slice(1).map(cell).join('')}</div></div>`
  await works(on(`<div role=grid>${row('Name', 'City', 'Total')}${row('Ada', 'Paris', '10')}</div>`))
  for (const way of ['look', 'read']) has(await works(way), 'Name', 'City', 'Total', 'Ada', 'Paris', '10')
})

// ------------------------------------------------------------------ names
test('a field in a component has the name that a person reads', async () => {
  const page = `${component('my-field', '<label for=i><slot></slot></label> <input id=i>')}${component('my-town', '<span id=n>Town</span> <input aria-labelledby=n>')}
    <my-field>Street</my-field><my-town></my-town><p><label for=q>Where to</label> <input id=q aria-label="destination field"></p>`
  has(await works(on(page)), /@\d+ Street=""/, /@\d+ Town=""/, /@\d+ Where to=""/)
  has(await works('fill Street Main\nfill Town Oslo\nfill "Where to" Rome'), 'Street="Main"', 'Town="Oslo"', 'Where to="Rome"')
  has(await works('fill "destination field" Bergen'), 'Where to="Bergen"')
})

test('forms in cards are read and used, whatever their fields are called', async () => {
  const names = ['children', 'matches', 'closest', 'parentElement', 'getAttribute', 'getBoundingClientRect', 'querySelectorAll', 'textContent', 'classList', 'tagName', 'nodeType', 'elements']
  const card = name => `<li class=card><h3><a href="${NOTE}?${name}">Lamp ${name}</a></h3><p>€ 12</p><form action=/save/cart method=post><label>Pieces <input name=${name} value=1></label><button>Add to cart</button></form></li>`
  const page = on(`<h1>Lamps</h1><ul>${names.map(card).join('')}</ul>`)
  const all = names.map(name => `Lamp ${name}`)
  has(await works(page), ...all)
  has(await works('read'), ...all)
  for (const name of names.slice(0, 4)) {
    has(await works(`${page}\nfill Pieces 3 --near "Lamp ${name}"\nclick "Add to cart" --near "Lamp ${name}" --expect "was saved"`), 'Pieces="3"')
    assert.deepEqual(last('cart'), { [name]: '3' })
  }
})

test('things that a page calls like our own are no trouble', async () => {
  const page = `<div id=ab>Named ab</div>${['body', 'URL', 'defaultView', 'createTreeWalker', 'scrollingElement', 'activeElement'].map(name => picture(name, `name=${name}`)).join('')}<form id=document><button type=button onclick="this.textContent = 'Gone'">Go</button></form>`
  has(await works(on(page, 'look')), 'Named ab', /@\d+\[Go\]/)
  has(await works('click Go\nread'), 'Gone')
})

const FAR = 'position: absolute; left: -9999px', DOT = 'position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%)'

test('a field that no person sees is a trap, and not offered', async () => {
  const traps = `<div style="${FAR}"><label>Website <input name=website></label><label for=fax>Fax</label> <input id=fax></div>
    <div style="${DOT}">Leave this empty <input aria-label=Homepage><select aria-label=Reason><option>One<option>Two</select><button type=button>Help</button></div>
    <input aria-label="Second mail" style="${FAR}"><input type=checkbox aria-label="Agree to all" style="${FAR}">
    <input name=surname placeholder="Your surname" autocomplete=off style="opacity: 0; position: absolute; width: 0; height: 0; z-index: -1">`
  const real = `<label>Name <input></label><label for=code>Code</label> <input id=code style="${FAR}"><label for=q style="${DOT}">Search</label><input id=q>
    <textarea aria-label="Editor content" style="position: absolute; width: 1px; height: 1px"></textarea>
    <span style="${DOT}"><input type=radio id=visa></span><label for=visa>Visa</label><select aria-label=Country style="${DOT}"><option>Norway<option>Spain</select>`
  for (const more of [[], ['read']]) {
    const out = await works(on(`<form>${traps}${real}</form>`, ...more))
    has(out, 'Name=""', 'Code=""', 'Search=""', 'Editor content=""', '( ) Visa', 'Country="Norway"')
    hasNot(out, /(Website|Fax|Homepage|Reason|Second mail|surname)="/, '[Help]', 'Agree')
  }
  has(await works('click Visa\njs visa.checked'), 'true')
})

test('the field without width that takes the text of a drawn editor is offered, and other such boxes are not', async () => {
  const none = 'position: absolute; width: 0; height: 19px; overflow: auto scroll'
  const page = `<div id=drawn style="position: relative; height: 200px" onmousedown="event.preventDefault(); code.focus()"><p aria-hidden=true>let a</p><div id=code role=textbox aria-label="Editor content" tabindex=0 style="${none}"></div></div><div role=textbox aria-label="Search helper" tabindex=0 contenteditable=true style="${none}"></div>
    <input aria-label="Copy helper" style="${none}; padding: 0; border: 0"><div id=bare role=textbox tabindex=0 style="${none}"></div>
    <script>code.editContext = new EditContext(); bare.editContext = new EditContext()</script>`
  const out = await works(on(page))
  has(out, /^ @\d+ Editor content=""$/m)
  hasNot(out, 'helper', /@2/)
  await works('click "Editor content"\ntype "let b"')
  has(await works('js code.editContext.text\nlook --full'), ' let b', 'Editor content="let b"')
})

test('the field out of sight that a terminal types into is offered once it has the cursor', async () => {
  const page = on(`<div onclick="keys.focus()">ready to go</div><textarea id=keys aria-label="Terminal input" style="${FAR}; width: 0; height: 0"></textarea>`)
  hasNot(await works(page), 'Terminal input')
  has(await works('click "ready to go"'), 'Terminal input=""')
  has(await works('type ls\njs keys.value'), ' ls')
})

test('a form that is the part of the page that scrolls', async () => {
  const page = `<style>html, body { height: 100%; margin: 0; overflow: hidden } form { height: 100%; overflow: auto }</style><form><input name=scrollTop aria-label=First><input name=clientHeight aria-label=Second>${'<p>Line</p>'.repeat(200)}<p>The last line</p></form>`
  has(await works(on(page, 'scroll bottom', 'look')), 'at the end', 'The last line')
})

// ------------------------------------------------------------------ using them
test('things without a box of their own can be clicked', async () => {
  const page = `${component('my-link', `<a href="${NOTE}?2"><slot></slot></a>`)}<a href="${NOTE}?1" style="display: contents"><b>Open the note</b></a> <my-link>More lamps</my-link>`
  const at = async name => works(`${on(page)}\nclick "${name}"\njs location.search`)
  has(await at('Open the note'), ' ?1')
  has(await at('More lamps'), ' ?2')
})

test('a choice whose own little circle is out of sight is made on its label', async () => {
  const page = ['position: absolute; left: -9999px', 'position: absolute; width: 1px; height: 1px; clip-path: inset(50%)', 'opacity: 0; position: absolute', 'appearance: none; width: 0; height: 0; margin: 0']
    .map((style, i) => `<p><input type=radio name=size id=s${i} style="${style}"><label for=s${i}>Size ${i}</label></p>`).join('')
  await works(on(page))
  for (const i of [0, 1, 2, 3]) has(await works(`click "Size ${i}"\njs document.querySelector(':checked').id`), ` s${i}`)
})

test('icons and pictures with a click of their own can be used', async () => {
  const from = site.saved('did').length
  const page = `${did}<svg onclick="did('close')" width=24 height=24 aria-label=Close><rect width=24 height=24 /></svg> ${picture('Lamp', `onclick="did('lamp')"`)}`
  has(await works(on(page, 'click Close', 'click Lamp')), 'clicked')
  assert.deepEqual(site.saved('did').slice(from), ['close', 'lamp'])
})

test('words in a component can be clicked, also when nothing marks them', async () => {
  const from = site.saved('did').length
  const page = `${did}${component('my-row', 'Plain words')}<my-row></my-row><script>document.querySelector('my-row').addEventListener('click', () => did('row'))</script>`
  await works(on(page, 'click "Plain words"'))
  assert.deepEqual(site.saved('did').slice(from), ['row'])
})

test('what takes no press says why', async () => {
  const from = site.saved('did').length
  has(await fails(on(`<a href=${NOTE} style="pointer-events: none">Old prices</a>`, 'click "Old prices"')), 'is disabled')
  has(await fails(on(`${did}<button onclick="document.body.style.pointerEvents = 'none'">Menu</button> ${button('Pay')}`, 'click Menu', 'click Pay')), 'an open menu')
  assert.equal(site.saved('did').length, from)
})

test('a page that asks for something without end opens once it stands', async () => {
  const { out, code, ms } = await it.run(on(`<h1>News</h1><p>Rain comes</p><script>setInterval(() => fetch('/wait/900'), 300)</script>`))
  assert.equal(code, 0, out)
  has(out, 'Rain comes')
  assert.ok(ms < 8000, `${ms} ms`)
})

// ------------------------------------------------------------------ tables
test('every column of a table of data keeps its place, also beside empty and merged cells', async () => {
  const table = (rows, more = '') => `<table ${more}>${rows.map(row => `<tr>${row}</tr>`).join('')}</table>`, icon = '<svg width=10 height=10 class="CLASS"><circle r=5 cx=5 cy=5 /></svg>'
  const page = [
    table(['<th><th>Jan<th>Feb<th>Mar', '<td>Bob<td><td>5<td>7', '<td>Cleo<td>3<td><td>', '<td><td><td><td>']),
    table(['<th>Day<th>Time<th>Class', '<td rowspan=2>Monday<td>9:00<td>Maths', '<td>10:00<td>Physics', '<td colspan=2>Tuesday<td>Free', '<td colspan=2 rowspan=2>Weekend<td>Chess', '<td>Judo']),
    table(['<th>Plan<th>Basic<th>Team', `<td>Login<td>${icon.replace('CLASS', 'icon-check')}<td>`, `<td>Export<td>${icon}<td>Yes`]),
    table(['<th>Photo<th>Lamp<th>Stock<th>Price', ...[1, 2].map(n => `<td><a href=${NOTE}?${n}><img alt="" src="data:," width=20 height=20></a><td><a href=${NOTE}?${n}>Lamp ${n}</a><td><td>${n} EUR`)]),
    table(['<th>City<th>Rain<th>Sun', '<td>Rome<td><td>9'].map((row, i) => row + (i ? '' : ' ')), 'class=press'),
    '<div role=grid><div role=row><div role=columnheader></div><div role=columnheader>Mon</div><div role=columnheader>Tue</div></div><div role=row><div role=rowheader>Yoga</div><div role=gridcell></div><div role=gridcell>18:00</div></div></div>',
    table(['<td><td>Left menu<td><td>News of today', '<td><td><td>1.<td>Story one']),
  ].join('<hr>') + '<style>.press tr { cursor: pointer }</style>'
  for (const say of ['look --full', 'read']) {
    const out = (await works(on(page, say))).replace(/@\d+ ?/g, '')
    has(out, ' - | Jan | Feb | Mar\n Bob | - | 5 | 7\n Cleo | 3\n Day | Time | Class\n Monday | 9:00 | Maths\n ^^ | 10:00 | Physics\n Tuesday | - | Free\n Weekend | - | Chess\n ^^ | ^^ | Judo\n',
      ' Login | (icon check)\n Export | (icon) | Yes\n', ' (image) | Lamp 1 | - | 1 EUR\n (image) | Lamp 2 | - | 2 EUR\n', ' City | Rain | Sun\n Rome | - | 9\n',
      ' - | Mon | Tue\n Yoga | - | 18:00\n', ' Left menu | News of today\n 1. | Story one')
  }
  has(await works('look Bob'), ' - | Jan | Feb | Mar\n Bob | - | 5 | 7')
})

test('a row with an empty cell is found by its words, and as it is shown', async () => {
  const row = (name, one) => `<tr><td>${name}<td>${one}<td>4<td><button onclick="document.title = '${name}'">Edit</button></tr>`
  const out = await works(on(`<table><tr><th>Name<th>Jan<th>Feb<th></tr>${row('Bob', '')}${row('Ann', 2)}</table>`, 'click Edit --near "Bob 4"', 'js document.title', 'js document.title = 0', 'click Edit --near "Bob | - | 4"', 'js document.title'))
  has(out, 'in "Bob | - | 4"')
  assert.equal(out.match(/^ Bob$/gm).length, 2, out)
})

// ------------------------------------------------------------------ raised and struck out
test('raised cents, powers and struck-out words are told apart from what stands beside them', async () => {
  const page = `<style>.old { text-decoration: line-through } sup { font-size: .6em } .far sup { margin-left: 4px }</style>
    <p>$19<sup>99</sup> per month<p class=far>€ 1.299<sup>95</sup><p>24<sup>50</sup> EUR<p>10<sup>6</sup> m<sup>2</sup>, (a+b)<sup>2</sup>, mol<sup>−1</sup>, log 10<sub>2</sub>, H<sub>2</sub>O
    <p>The 1<sup>st</sup>, 3<sup>e</sup>, Brand<sup>TM</sup>, Shop<sup>®</sup>, fact<sup>[1]</sup>, claim<sup>*</sup>, since 2019<sup><a href=${NOTE}>3</a></sup>
    <p>Desk <s>$49</s> $39, <del>Old <b>name</b></del> New name, <span class=old><b>$</b><i>89</i></span> $69<ul><li><s>Buy milk</s><li class=old>Buy eggs<li>Buy bread</ul><div class=old><p>First<p>Second</div>
    <button onclick="document.title = 'Bought'">Buy <s>$5</s> $4</button>`
  for (const say of ['look', 'read']) {
    const out = (await works(on(page, say))).replace(/@\d+ ?/g, '')
    has(out, ' $19.99 per month\n € 1.299,95\n 24.50 EUR\n 10^6 m^2, (a+b)^2, mol^−1, log 10_2, H2O\n The 1st, 3e, BrandTM, Shop®, fact[1], claim*, since 2019 3\n',
      ' Desk $49 (struck out) $39, Old name (struck out) New name, $89 (struck out) $69\n', /Buy milk \(struck out\)\n.*Buy eggs \(struck out\)\n.*Buy bread\n First \(struck out\)\n Second \(struck out\)\n/, 'Buy $5 (struck out) $4')
  }
  has(await works('click "Buy $5 $4"\njs document.title'), 'clicked', ' Bought')
})

// ------------------------------------------------------------------ opacity 0
test('a message that waits at opacity 0 is not on the page before it appears', async () => {
  const page = `<style>.wait { opacity: 0; transition: opacity .2s } .on { opacity: 1 } #saved { position: fixed; bottom: 9px; right: 9px }</style>
    <input aria-label=Name><p class=wait id=taken>Name is taken</p><div class=wait id=saved>Settings saved</div>
    <button onclick="saved.classList.add('on'); setTimeout(() => saved.classList.remove('on'), 1500)">Save</button> <button onclick="taken.classList.add('on')">Check</button><div style="height: 2000px"></div><p>End`
  hasNot(await works(on(page)), 'Name is taken', 'Settings saved')
  hasNot(await works('scroll down\nlook --full'), 'Name is taken', 'Settings saved')
  has(await works('click Save --expect "Settings saved"\nwait gone "Settings saved" --timeout 5'), 'found "Settings saved"', '"Settings saved" is gone')
  has(await works('click Check'), '+ Name is taken')
})

test('what fades in further down, and what can be used at opacity 0, is still shown', async () => {
  const page = `<style>.later { opacity: 0; transition: opacity .2s } .in { opacity: 1 } .row button { opacity: 0 } .cap { position: absolute; opacity: 0 }</style>
    <p class=row>Invoice 7 <button onclick="document.title = 'Deleted'">Delete</button></p><div class=cap><h3>Caption</h3><a href=${NOTE}>See the lamp</a></div><label><input type=checkbox style="opacity: 0"> I agree</label>
    <div style="height: 2000px"></div><section class=later><h2>Our story</h2><p>Founded long ago</section>
    <script>new IntersectionObserver(all => all.forEach(one => one.isIntersecting && one.target.classList.add('in'))).observe(document.querySelector('.later'))</script>`
  for (const say of ['look --full', 'read']) {
    const out = await works(on(page, say))
    has(out, /Invoice 7 .*Delete/, 'See the lamp', /\[ \] I agree/, '## Our story\n Founded long ago')
    hasNot(out, 'Caption')
  }
  has(await works('click Delete\njs document.title\nscroll down\nwait 500ms\nlook --full'), ' Deleted', 'Founded long ago')
})

// ------------------------------------------------------------------ small things
test('a bar shows how far it is, and not the words for old browsers', async () => {
  const page = `<p>Load <progress value=70 max=100>32%</progress> <progress>wait</progress> <progress aria-label=Upload value=.4></progress> Rating <meter value=4 max=5>4 stars</meter> Disk <meter value=.6>full</meter>`
  has(await works(on(page)), ' Load (progress 70%) (progress) (Upload: progress 40%) Rating (meter 4 of 5) Disk (meter 60%)')
})

test('what is flattened to nothing is not printed', async () => {
  const page = `<div style="transform: scaleY(0)"><p>Folded</p></div><div style="transform: scale(0)">Shrunk</div><div style="scale: 1 0">Pressed</div>
    <div style="transform: scale(.5)">Half</div><div style="transform: translate(3px); height: 0">Moved</div><div style="transform: rotate(90deg); width: 80px">Turned</div>`
  const out = await works(on(page))
  has(out, ' Half\n Moved\n Turned')
  hasNot(out, 'Folded', 'Shrunk', 'Pressed')
})

test('reading keeps the numbers of a list', async () => {
  const page = `<ol start=5><li>Five<li>Six<li value=9>Nine<li style="display: none">Hidden<li><b>Ten</b> with <i>more</i></ol><ol reversed><li>Two<li>One</ol>
    <ol type=a><li><b>Red</b><li><b>Blue</b><ol><li>Navy</ol><li><b>Green</b></ol><ol style="list-style: none"><li>Home<li>Shop</ol><ul><li>Dot</ul>`
  has(await works(on(page, 'read')), ' 5. Five\n 6. Six\n 9. Nine\n 10. Ten with more\n 2. Two\n 1. One\n a. Red\n b. Blue | 1. Navy\n c. Green\n - Home\n - Shop\n - Dot')
})

test('a field that cannot be typed into says so', async () => {
  const page = `<label>Total <input value=12 readonly></label> <label>Terms <textarea readonly>Fixed</textarea></label> <label>Gone <input value=x readonly disabled></label> <label>Agree <input type=checkbox readonly></label> <label>Free <input value=1></label>`
  has(await works(on(page)), 'Total="12"(read-only)', 'Terms="Fixed"(read-only)', 'Gone="x"(disabled)', /\[ \] Agree @/, /Free="1"$/m)
})
