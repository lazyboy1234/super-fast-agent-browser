// The customers of a company that repairs fridges and cold rooms.
import { FIRST, LAST, random, slug } from './seed.mjs'

export const TEAM = ['Ada Lopez', 'Bruno Quist', 'Mina Evans', 'Sven Dahl']
export const CITIES = { Linz: '732', Graz: '316', Salzburg: '662', Innsbruck: '512', Klagenfurt: '463' }
export const STAGES = ['New', 'Offer sent', 'Negotiation', 'Won', 'Lost']
export const KINDS = ['Note', 'Call', 'E-mail', 'Visit']
// Per hour: planned visit, then emergencies on weekdays, in the evening or on Saturday, on Sunday or a public holiday.
export const PRICES = {
  2025: { Gold: [67, 80, 95, 113], Silver: [73, 91, 112, 136], Bronze: [79, 100, 123, 150], None: [85, 113, 143, 178] },
  2026: { Gold: [70, 84, 99, 118], Silver: [76, 95, 117, 142], Bronze: [82, 104, 128, 156], None: [88, 118, 149, 186] },
  2027: { Gold: [72, 87, 102, 122], Silver: [79, 98, 121, 147], Bronze: [85, 108, 132, 161], None: [92, 122, 154, 192] },
}

const TRADES = ['Bakery', 'Butcher', 'Flowers', 'Dairy', 'Fish Market', 'Pharmacy', 'Ice Cream', 'Catering', 'Hotel', 'Wine Bar', 'Grocery']
const STREETS = ['Main Street', 'Station Road', 'Market Square', 'Mill Lane', 'River Street', 'Church Road', 'Garden Street']
const MACHINES = ['Walk-in cold room', 'Display fridge', 'Freezer room', 'Ice machine', 'Under-counter fridge', 'Blast chiller']
const DEALS = ['Yearly service 2027', 'New display fridge', 'Second cold room', 'Repair of the freezer room', 'Ice machine, rental', 'Energy check', 'New compressor']
const LOG = {
  Note: ['Pays late, but always pays.', 'Wants everything by e-mail, no letters.', 'The yard is closed between twelve and two.'],
  Call: ['Asked when the next service is due.', 'The fridge is loud again. Sven will have a look at it.', 'Nobody answered, left a message.', 'Wanted to know how long a repair takes.'],
  'E-mail': ['Sent the offer once more.', 'Sent the service report.', 'Asked for the serial numbers.'],
  Visit: ['Yearly service done, all fine.', 'Changed the door seal of the cold room.', 'Measured the room for a new machine.'],
}

export function companies() {
  const r = random(808)
  const pick = list => list[Math.floor(r() * list.length)]
  const number = city => `+43${CITIES[city]}555${String(1000 + Math.floor(r() * 9000))}`
  const person = (id, name, role, city) => ({ id, name, role, phone: number(city), email: `${slug(name).replace('-', '.')}@example.com` })
  const entry = i => {
    const day = new Date(Date.UTC(2026, 10, 13 - Math.floor((i + r()) * 24))).toISOString().slice(0, 10)
    const type = pick(KINDS)
    return { type, date: day, by: pick(TEAM), text: pick(LOG[type]) }
  }
  const all = Array.from({ length: 128 }, (_, i) => {
    const name = `${LAST[(i * 7 + 3) % 20]} ${TRADES[(i * 4 + Math.floor(i / 20)) % 11]}`
    const city = pick(Object.keys(CITIES))
    const contract = pick(['Gold', 'Silver', 'Silver', 'Bronze', 'Bronze', 'None'])
    const people = Array.from({ length: 1 + Math.floor(r() * 3) }, (_, n) => person(n + 1, `${FIRST[(i * 3 + n * 7) % 20]} ${LAST[(i * 11 + n * 5) % 20]}`, ['Owner', 'Branch manager', 'Accounts'][n], city))
    return {
      id: 4001 + i, name, city, street: `${pick(STREETS)} ${1 + Math.floor(r() * 90)}`, phone: number(city), owner: pick(TEAM), contract,
      since: 2016 + Math.floor(r() * 10), discount: contract === 'None' ? 0 : pick([0, 0, 0, 5, 10]), machines: [...new Set([pick(MACHINES), pick(MACHINES), pick(MACHINES)])], people,
      deals: [...new Set([pick(DEALS), pick(DEALS), pick(DEALS)])].slice(0, Math.floor(r() * 4)).map((title, n) => ({ id: n + 1, title, value: 40 * Math.round(8 + r() * 150), stage: pick(STAGES) })),
      activity: Array.from({ length: 3 + Math.floor(r() * 14) }, (_, n) => entry(n)),
    }
  })

  // The customers the tasks are about, and the ones with nearly the same name.
  const set = (at, values) => Object.assign(all[at], values)
  set(37, { name: 'Meyer Bakery', city: 'Linz', contract: 'Bronze', phone: '+437325552210', people: [person(1, 'Irena Kaya', 'Owner', 'Linz'), person(2, 'Jakub Holm', 'Branch manager', 'Linz')],
    deals: [{ id: 1, title: 'Yearly service 2027', value: 640, stage: 'Offer sent' }, { id: 2, title: 'Second cold room', value: 5200, stage: 'Offer sent' }] })
  set(87, { name: 'Meyer Bakery', city: 'Graz', phone: '+433165558117', people: [person(1, 'Olga Turner', 'Owner', 'Graz')], deals: [{ id: 1, title: 'Second cold room', value: 4400, stage: 'Negotiation' }] })
  set(64, { name: 'Rossi Flowers', city: 'Salzburg', contract: 'Silver', phone: '+436625552106', since: 2021, discount: 10, machines: ['Walk-in cold room', 'Display fridge'],
    people: [person(1, 'Carla Rossi', 'Owner', 'Salzburg')] })
  return all.map(one => ({ ...one, activity: one.activity.toReversed().map((entry, i) => ({ id: i + 1, ...entry })) }))
}
