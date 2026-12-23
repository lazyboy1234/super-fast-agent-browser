// Page views for the tests, drawn as text: <link> [button] {field="value"} (radio).
// A line may start with its region, as in "nav: <Docs>". `mark` makes the keys of a new page.
// Of several things with one name each has its line as its row, like page.js finds them.
const KINDS = { '<': 'link', '[': 'button', '{': 'text', '(': 'radio' }

export function view(text, mark = '') {
  const controls = new Map(), seen = {}
  const rows = text.split('\n').map(row => row.replace(/^(nav|main|header|footer|aside|dialog|banner): /, '').replace(/[[{(][^\]})]+[\]})]/g, '|').replace(/[<>]/g, '').split('|').map(part => part.trim()).filter(Boolean))
  const lines = text.split('\n').map((row, line) => {
    const [, region = 'page', rest] = /^(?:(nav|main|header|footer|aside|dialog|banner): )?(.*)$/.exec(row), keys = []
    const words = rest.replace(/([<[{(])([^>\]})]+)[>\]})](\(disabled\))?/g, (all, open, inside, off) => {
      if (inside === 'disabled') return all
      const [, name, value = ''] = /^(.*?)(?:="(.*)")?$/.exec(inside), kind = KINDS[open]
      seen[name] = (seen[name] || 0) + 1
      const key = mark + name + (seen[name] > 1 ? '#' + seen[name] : '')
      keys.push(key)
      controls.set(key, { key, id: key, kind, name, value, region, line, off: !!off })
      const at = '\uE000\uE001'
      return (kind === 'button' ? `${at}[${name}]` : kind === 'text' ? `${at} ${name}="${value}"` : kind === 'radio' ? `${at}( ) ${name}` : `${at} ${name}`) + (off ? '\uE004' + off : '')
    })
    return { region, text: words, keys }
  })
  for (const all of Map.groupBy(controls.values(), c => c.kind + c.name).values()) {
    if (all.length > 1 && all[0].kind !== 'link') for (const c of all) c.row = [rows[c.line], [...controls.values()].filter(o => o.line === c.line && o.kind !== 'link').map(o => o.name), []]
  }
  return { title: 'Test', url: 'https://a.example/', lines, controls, modal: false, busy: false, status: 200 }
}
