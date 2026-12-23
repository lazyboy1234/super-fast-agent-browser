// The shared drive of the same small interior design company.
import { FIRST, LAST, TODAY, random, slug } from './seed.mjs'

export const ME = 'Ida Berger'
export const ROLES = ['Can view', 'Can comment', 'Can edit']
export const STAFF = [...new Set(['Rosa Lopez', 'Sven Meyer', 'Pavel Novak', 'Hugo Adler', 'Mina Dahl', 'Tilda Evans', 'Noah Garcia', 'Clara Novak',
  ...Array.from({ length: 30 }, (_, i) => `${FIRST[(i * 7 + 3) % 20]} ${LAST[(i * 3 + 5 + Math.floor(i / 20)) % 20]}`)])]
  .map(name => ({ name, email: `${slug(name).replace('-', '.')}@example.com` }))

const CUSTOMERS = ['Weir house', 'Library café', 'Dentist Mill Lane', 'School kitchen', 'Harbour office', 'Loft Canal Street', 'Yoga studio', 'Bookshop']
const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October']
const list = (n, name) => Array.from({ length: n }, (_, i) => name(String(i + 1).padStart(2, '0'), i))

// A folder is an object, a file is a name in the list "in".
const TREE = {
  Archive: { 2024: { 'Autumn campaign': { in: ['Budget autumn 2024.xlsx', 'Flyer autumn 2024.pdf', 'Text for the website.docx'] }, in: ['Price list 2024.pdf', 'Trade fair notes.docx'] }, 2023: { in: ['Price list 2023.pdf', 'Old logo.png'] }, in: [] },
  Contracts: { 2023: { in: ['Bianchi Fabrics contract 2023.pdf', 'Van lease.pdf'] }, 2024: { in: ['Lopez Lighting contract 2024.pdf', 'Office rent.pdf'] }, 2025: { in: ['Cermak Timber contract 2025.pdf', 'Meyer Paints contract 2025.pdf', 'Cleaning.pdf'] }, 2026: { in: ['Bianchi Fabrics contract 2026.pdf', 'Insurance 2026.pdf', 'Lopez Lighting contract 2026.pdf'] }, in: ['Contract template.docx'] },
  Finance: { 'Invoices 2026': { in: months.flatMap((m, i) => [`${String(i + 1).padStart(2, '0')} ${m} incoming.pdf`, `${String(i + 1).padStart(2, '0')} ${m} outgoing.pdf`]) }, in: ['Budget 2026.xlsx', 'Budget 2027 draft.xlsx', 'Tax letter.pdf'] },
  Marketing: { 'Autumn campaign': { Photos: { in: list(12, n => `Autumn photo ${n}.jpg`) }, in: ['Plan autumn 2026.docx', 'Budget autumn 2026.xlsx', 'Flyer front.pdf', 'Flyer back.pdf', 'Newsletter text.docx'] }, 'Spring campaign': { in: ['Plan spring 2027.docx', 'Ideas.docx'] }, 'Website photos': { in: list(84, n => `Website ${n}.jpg`) }, in: ['Logo.svg', 'Logo white.svg', 'Style guide.pdf'] },
  Projects: Object.fromEntries([...CUSTOMERS.map((name, i) => [name, { Photos: { in: list(3 + i % 4, n => `${name} ${n}.jpg`) }, in: ['Floor plan.pdf', 'Offer.pdf', 'Materials.xlsx', ...i % 2 ? ['Meeting notes.docx'] : []] }]), ['in', ['Project list.xlsx']]]),
  Scans: { in: list(6, (n, i) => `Scan_0${141 + i}.pdf`) },
  Staff: { 'Holiday plans': { in: ['Holidays 2026.xlsx', 'Holidays 2027.xlsx'] }, in: ['Phone list.pdf', 'First day checklist.docx', 'Van rules.pdf'] },
  Templates: { in: ['Letter.docx', 'Offer.docx', 'Invoice.docx', 'Delivery note.docx'] },
  in: ['Read me first.docx', 'Office map.pdf'],
}

// What one sees on the first page of the scans.
const SCANS = [
  ['Delivery note 88213', 'Lopez Lighting', '12 ceiling lamps, white', 'Received: Noah Garcia, 2 November 2026'],
  ['Contract for the year 2026', 'between Cermak Timber and Lindholt Interiors', 'Oak and ash boards, delivery every second month, prices fixed until December 2026.', 'Signed for Cermak Timber: Bruno Cermak, 12 January 2026', 'Signed for Lindholt Interiors: ____________________'],
  ['Parking permit', 'Town hall, traffic office', 'Van with the number plate LI 204, valid in Canal Street until 31 March 2027'],
  ['Offer 4471', 'Cermak Timber', '30 oak boards, 27 mm, planed: €1,284.00', 'Valid until 30 November 2026'],
  ['Contract for the year 2026', 'between Cermak Timber and Lindholt Interiors', 'Oak and ash boards, delivery every second month, prices fixed until December 2026.', 'Signed for Cermak Timber: Bruno Cermak, 12 January 2026', 'Signed for Lindholt Interiors: Clara Novak, 19 January 2026'],
  ['Repair of the coffee machine', 'Receipt 3310', 'New pump, one hour of work: €86.50', 'Paid in cash'],
]
const OFFICE = 'Lindholt Interiors, 14 Weaver Street'
const PAGE = {
  pdf: name => [name, OFFICE, 'This page has been scanned or exported. The original is in the paper archive.'],
  docx: name => [name, 'Last read by the whole team in spring.', 'Please change this document only after you have talked to Clara.'],
}

export function files() {
  const r = random(2203)
  const pick = items => items[Math.floor(r() * items.length)]
  const all = []
  let id = 8000
  const add = (name, parent, folder) => {
    const type = folder ? 'folder' : name.split('.').pop()
    const scan = /^Scan_0(\d+)/.exec(name)
    const day = new Date(Date.UTC(2026, 10, 15 - Math.floor(r() * r() * 600))).toISOString().slice(0, 10)
    const one = {
      id: id++, name, parent, type,
      size: folder ? 0 : Math.round({ jpg: 2400, png: 900, svg: 12, xlsx: 60, docx: 90, pdf: 700 }[type] * (0.4 + r() * 2)),
      changed: scan ? '2026-11-10' : day > TODAY ? TODAY : day, by: scan ? 'Noah Garcia' : pick(STAFF.slice(3, 9)).name,
      people: [{ name: ME, role: 'Owner' }], link: false,
    }
    const page = scan ? SCANS[scan[1] - 141] : PAGE[type]?.(name.replace(/\.\w+$/, ''))
    if (page) one.page = page
    all.push(one)
    return one
  }
  const grow = (tree, parent) => {
    for (const [name, inside] of Object.entries(tree)) if (name !== 'in') grow(inside, add(name, parent, true).id)
    for (const name of tree.in || []) add(name, parent)
  }
  grow(TREE, 0)

  const at = (...names) => names.reduce((parent, name) => all.find(one => one.parent === (parent?.id || 0) && one.name === name), null)
  const share = (one, people, link = false) => { for (const [name, role] of people) one.people.push({ name, role }); one.link = link }
  share(at('Marketing', 'Autumn campaign'), [['Mina Dahl', 'Can edit'], ['Pavel Novak', 'Can edit']], true)
  share(at('Archive', '2024', 'Autumn campaign'), [['Pavel Novak', 'Can view']])
  share(at('Projects'), [['Hugo Adler', 'Can edit'], ['Mina Dahl', 'Can edit'], ['Noah Garcia', 'Can comment']])
  share(at('Finance'), [['Tilda Evans', 'Can edit'], ['Clara Novak', 'Can view']])
  share(at('Marketing', 'Website photos'), [['Rosa Lopez', 'Can view']], true)
  return all
}
