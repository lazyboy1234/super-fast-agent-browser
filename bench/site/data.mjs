// Everything the sites start with. Same seed, same data, on every machine.
import { FIRST, LAST, random, slug } from './seed.mjs'
import { mail } from './mail-data.mjs'
import { files } from './files-data.mjs'
import { claims } from './claims-data.mjs'
import { companies } from './crm-data.mjs'

export { TODAY } from './seed.mjs'

const LINES = {
  Jackets: ['Fjord Shell', 'Tarn Rain Jacket', 'Ridge Parka', 'Coastline Anorak', 'Drift Windbreaker', 'Glacier Hardshell', 'Birch Softshell', 'Harbour Raincoat', 'Summit Down Jacket', 'Loch Pullover'],
  Tents: ['Heron 2', 'Heron 3', 'Osprey Solo', 'Basecamp 4', 'Basecamp 6', 'Dune Tarp', 'Alder 2', 'Alder 3', 'Polar Dome', 'Field Shelter'],
  Backpacks: ['Lomvi 28', 'Lomvi 40', 'Trailhead 55', 'Trailhead 65', 'Commuter 18', 'Quarry 35', 'Quarry 45', 'Daybreak 22', 'Switchback 30', 'Portage 70'],
  Footwear: ['Skerry Boot', 'Skerry Mid', 'Pebble Trail Shoe', 'Marsh Wellington', 'Cairn Boot', 'Cairn Low', 'Tide Sandal', 'Frost Boot', 'Gravel Runner', 'Hut Slipper'],
  Cooking: ['Ember Stove', 'Ember Stove Duo', 'Kettle 0.9', 'Nesting Pots', 'Titan Mug', 'Spice Box', 'Cutlery Roll', 'Windscreen', 'Cool Bag 12', 'Coffee Press'],
  Lighting: ['Skarv Headlamp', 'Skarv Headlamp Pro', 'Lantern Mini', 'Lantern Max', 'Clip Light', 'Beacon Torch', 'Beacon Torch XL', 'String Lights', 'Bike Front Light', 'Bike Rear Light'],
}
const BRANDS = ['Nordvik', 'Pine & Harbour', 'Altera', 'Kestrel', 'Oxbow']
const COLOURS = ['Black', 'Green', 'Navy', 'Orange', 'Sand', 'Grey']
const RANGE = { Jackets: [89, 340], Tents: [149, 620], Backpacks: [59, 260], Footwear: [35, 230], Cooking: [12, 140], Lighting: [14, 110] }
const SIZES = { Jackets: ['S', 'M', 'L', 'XL'], Footwear: ['38', '39', '40', '41', '42', '43', '44'] }

function products() {
  const r = random(41)
  const pick = list => list[Math.floor(r() * list.length)]
  let number = 10240
  return Object.entries(LINES).flatMap(([category, names]) => names.map(name => {
    const [low, high] = RANGE[category]
    const first = Math.floor(r() * COLOURS.length)
    const colours = [0, 1, 2].slice(0, 2 + Math.round(r())).map(i => COLOURS[(first + i * 2) % COLOURS.length])
    const p = {
      id: slug(name),
      code: `${category.slice(0, 2).toUpperCase()}-${number += 1 + Math.floor(r() * 37)}`,
      name, category,
      brand: pick(BRANDS),
      price: Math.round(low + r() * (high - low)) - 0.05,
      rating: Math.round((3.4 + r() * 1.5) * 10) / 10,
      reviews: 4 + Math.floor(r() * 420),
      weight: 90 + Math.floor(r() * 2400),
      waterproof: ['Jackets', 'Tents', 'Footwear'].includes(category) && r() < 0.55,
      colours,
      sizes: SIZES[category] || [],
      soldOut: r() < 0.12 ? [...colours] : r() < 0.25 ? [pick(colours)] : [],
    }
    return Object.assign(p, FIXED[p.id])
  }))
}

// The products the tasks name are set by hand.
const FIXED = {
  'tarn-rain-jacket': { waterproof: true, rating: 4.4, price: 118.95, soldOut: [] },
  'harbour-raincoat': { waterproof: true, rating: 4.7, price: 129.95, soldOut: ['Black', 'Navy'], colours: ['Black', 'Navy'] },
  'coastline-anorak': { waterproof: true, rating: 4.6, price: 164.95, soldOut: [] },
  'glacier-hardshell': { waterproof: true, rating: 4.8, price: 289.95, soldOut: [] },
  'fjord-shell': { waterproof: true, rating: 4.5, price: 178.95, soldOut: ['Navy'], colours: ['Navy', 'Orange', 'Grey'] },
  'drift-windbreaker': { waterproof: false, rating: 4.8, price: 94.95, soldOut: [] },
  'lomvi-28': { colours: ['Black', 'Green', 'Sand'], price: 112.95, soldOut: [] },
  'skarv-headlamp': { colours: ['Black', 'Orange'], price: 39.95, soldOut: [] },
  'heron-2': { colours: ['Green', 'Sand', 'Orange'], price: 319.95, soldOut: ['Green'] },
}

export const PEOPLE = ['Mara Lindqvist', 'Tom Becker', 'Aiko Tanaka', 'Samuel Osei', 'Lena Hofer', 'Rafael Duarte', 'Priya Nair', 'Jonas Wirth']
export const LABELS = ['bug', 'feature', 'regression', 'duplicate', 'documentation', 'performance', 'calendar', 'export', 'billing', 'mobile', 'needs info']

const TITLES = [
  'Sidebar overlaps the content on narrow windows', 'Add keyboard shortcut for archive', 'Search ignores accents', 'Attachment preview is blurry',
  'Dark theme: links are hard to read', 'Slow first load with more than 500 projects', 'Invite e-mail arrives twice', 'Allow custom status names',
  'Time tracking rounds down', 'Comments lose line breaks', 'Mobile: menu button does nothing', 'Webhook retries never stop',
  'Print view cuts off the last column', 'Remember the last used filter', 'Two factor code field rejects pasted text', 'Wrong currency on the invoice PDF',
  'Drag and drop flickers in the board view', 'Undo for deleted comments', 'API returns 500 for empty lists', 'Filter by several labels at once',
  'Notifications marked as read come back', 'Typo in the welcome message', 'Avatar upload fails for HEIC files', 'Board columns forget their width',
  'Let guests see the roadmap', 'Date picker opens off screen', 'Import from spreadsheet skips the first row', 'Emoji break the title width',
]
const TALK = [
  'Same here, on the latest version.', 'Could you share the browser and version you use?', 'I can no longer see this after clearing the cache.',
  'We hit this every week. A workaround would already help.', 'Thanks for the report, we are looking into it.', 'This also happens for guests in our workspace.',
]

function issues() {
  const r = random(97)
  const pick = list => list[Math.floor(r() * list.length)]
  const special = [
    {
      title: 'CSV export stops after 10,000 rows', labels: ['bug', 'export'], assignee: 'Aiko Tanaka', author: 'Lena Hofer',
      body: 'We export about 34,000 rows every month. Since the update the file ends after row 10,000. There is no error message, the download simply looks finished.',
      comments: [
        ['Samuel Osei', 'Same for us. The Excel export is not affected, only CSV.'],
        ['Aiko Tanaka', 'Confirmed. The new exporter pages through the data and stops after the first page. We plan to fix this in 4.3.0.'],
        ['Lena Hofer', '4.3.0 is only due in spring. Is there any chance for something earlier? We were told 4.2.2 at first.'],
        ['Rafael Duarte', 'As a workaround: filter by month and export each month on its own.'],
        ['Aiko Tanaka', '4.2.2 went out this morning without it, sorry for the confusion.'],
        ['Mara Lindqvist', 'We talked about it today. The fix is small enough to move it forward: it will ship in 4.2.3, not in 4.3.0.'],
        ['Lena Hofer', 'Great, thank you! We will wait for that one.'],
      ],
    },
    {
      title: 'Calendar shows Sunday as the first day of the week', labels: ['bug', 'calendar'], assignee: null, author: 'Jonas Wirth',
      body: 'My profile says the week starts on Monday. The month view follows that, the week view starts on Sunday since the last update.',
      comments: [['Priya Nair', 'I see this too, but only in the week view.']],
    },
    {
      title: 'Calendar: events on the last day of the month are hidden', labels: ['bug', 'calendar'], assignee: 'Tom Becker', author: 'Priya Nair',
      body: 'Events on the 31st do not show up in the month view.', comments: [],
    },
    {
      title: 'Excel export has no header row', labels: ['bug', 'export'], assignee: 'Rafael Duarte', author: 'Samuel Osei',
      body: 'The first line of the file is already data.', comments: [['Rafael Duarte', 'Fixed on main, ships in 4.2.2.']],
    },
  ]
  const duplicates = new Set([6, 17, 29, 41, 52])
  const places = [33, 14, 21, 58]
  return Array.from({ length: 86 }, (_, i) => {
    const at = places.indexOf(i)
    const base = at >= 0 ? special[at] : {
      title: TITLES[i % TITLES.length] + (i >= TITLES.length ? [' (web)', ' (desktop app)', ' (after 4.2)'][Math.floor(i / TITLES.length) - 1] : ''),
      labels: [pick(['bug', 'bug', 'feature', 'documentation', 'performance']), ...(r() < 0.35 ? [pick(['mobile', 'billing', 'needs info'])] : [])],
      assignee: r() < 0.6 ? pick(PEOPLE) : null,
      author: pick(PEOPLE),
      body: 'Steps: open the workspace, do the thing in the title, compare with what the help page says. It worked before the last update.',
      comments: Array.from({ length: Math.floor(r() * 4) }, () => [pick(PEOPLE), pick(TALK)]),
    }
    const labels = duplicates.has(i) ? [...base.labels, 'duplicate'] : i === 70 || i === 81 ? [...base.labels, 'duplicate'] : base.labels
    return {
      id: 1204 - i, title: base.title, body: base.body, author: base.author, assignee: base.assignee, labels,
      status: at >= 0 || duplicates.has(i) ? 'open' : i === 70 || i === 81 || r() < 0.42 ? 'closed' : 'open',
      age: i + 1,
      comments: base.comments.map(([author, text]) => ({ author, text })),
    }
  })
}

export const OFFICES = ['Vienna', 'Lisbon', 'Oslo', 'Toronto', 'Singapore']
export const ROLES = ['Admin', 'Editor', 'Read only']

function users() {
  const r = random(7)
  const pick = list => list[Math.floor(r() * list.length)]
  const named = { 23: ['Daniel Okafor', 'Vienna', 'd.okafor'], 71: ['Daniel Okafor', 'Lisbon', 'daniel.okafor'], 104: ['Daniela Okafor', 'Lisbon', 'daniela.okafor'] }
  const heavy = { 12: 912.4, 57: 948.1, 98: 871.9, 40: 868.2 }
  return Array.from({ length: 137 }, (_, i) => {
    const name = named[i]?.[0] || `${FIRST[i % 20]} ${LAST[(i * 7 + Math.floor(i / 20)) % 20]}`
    const day = 1 + Math.floor(r() * 28)
    return {
      id: 5001 + i, name,
      email: `${named[i]?.[2] || slug(name).replace('-', '.')}@example.com`,
      office: named[i]?.[1] || pick(OFFICES),
      role: heavy[i] ? 'Editor' : pick(['Admin', 'Editor', 'Editor', 'Read only']),
      storage: heavy[i] || Math.round(r() * 8200) / 10,
      seen: `2026-${String(5 + Math.floor(r() * 6)).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
      status: r() < 0.9 ? 'Active' : 'Suspended',
    }
  })
}

const settings = () => ({
  name: 'Tom Becker', title: 'Operations lead', phone: '+4915550100', about: 'Keeps the harbour office running.',
  street: 'Speicherstrasse 8', postcode: '20457', city: 'Hamburg', country: 'Germany',
  language: 'English', timezone: 'Europe/Berlin', dates: '31.12.2026', week: 'Sunday',
  mentions: true, assigned: true, comments: true, summary: true, news: true, security: true, frequency: 'Daily',
})

export const TOURS = ['Harbour by morning', 'Harbour at dusk', 'Lighthouse walk', 'Old shipyard', 'Island hopping']
export const PLANS = {
  starter: { name: 'Starter', monthly: 0, yearly: 0, seats: 1 },
  studio: { name: 'Studio', monthly: 12, yearly: 10, seats: 1 },
  team: { name: 'Team', monthly: 19, yearly: 16, seats: 5 },
  business: { name: 'Business', monthly: 32, yearly: 27, seats: 10 },
}

export const fresh = () => ({
  products: products(), cart: [], orders: [],
  issues: issues(), users: users(),
  account: { email: 'tom.becker@example.com', password: 'harbour-42-lamp' }, settings: settings(),
  bookings: [], billing: { plan: 'studio', cycle: 'monthly', seats: 3 },
  mail: mail(), mailSeen: [], drafts: [], sent: [],
  files: files(), claims: claims(), companies: companies(),
})
