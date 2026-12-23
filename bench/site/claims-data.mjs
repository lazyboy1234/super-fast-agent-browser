// The travel claims of one person at a small college.
import { random } from './seed.mjs'

export const ME = { name: 'Clara Jensen', number: '20418', unit: 'Library' }
export const TYPES = ['Train', 'Bus or tram', 'Taxi', 'Flight', 'Own car', 'Hotel', 'Conference fee', 'Other']
export const COUNTRIES = ['Austria', 'Belgium', 'Croatia', 'Czechia', 'Denmark', 'Estonia', 'Finland', 'France', 'Germany', 'Greece', 'Hungary', 'Iceland', 'Ireland', 'Italy', 'Latvia', 'Lithuania', 'Luxembourg', 'Malta', 'Netherlands', 'Norway', 'Poland', 'Portugal', 'Romania', 'Slovakia', 'Slovenia', 'Spain', 'Sweden', 'Switzerland', 'United Kingdom']
export const CENTRES = {
  4100: 'Principal\'s office', 4110: 'Finance', 4120: 'Personnel', 4130: 'Buildings', 4210: 'Languages', 4220: 'History', 4230: 'Mathematics', 4240: 'Natural sciences', 4250: 'Music',
  4310: 'Student advice', 4320: 'International office', 4400: 'Library, general', 4410: 'Library, conservation', 4420: 'Library, reading room', 4430: 'Archive', 4500: 'Computer centre', 4600: 'Sports', 4700: 'Projects with partners',
}

const TRIPS = [
  ['Leuven', 'Belgium', 'Visit to the university library'], ['Lyon', 'France', 'Conference on small archives'], ['Utrecht', 'Netherlands', 'Training: new catalogue rules'], ['Aarhus', 'Denmark', 'Meeting of the reading room group'],
  ['Graz', 'Austria', 'Book fair'], ['Turku', 'Finland', 'Exchange of staff'], ['Bergen', 'Norway', 'Talk about old maps'], ['Porto', 'Portugal', 'Conference on open access'], ['Basel', 'Switzerland', 'Workshop on book binding'],
]
const plus = (day, n) => new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10)

export function claims() {
  const r = random(515)
  const pick = list => list[Math.floor(r() * list.length)]
  const old = Array.from({ length: 16 }, (_, i) => {
    const from = plus('2025-02-03', i * 38 + Math.floor(r() * 9))
    const nights = 1 + Math.floor(r() * 3)
    const to = plus(from, nights)
    const [place, country, purpose] = TRIPS[i * 5 % TRIPS.length]
    return {
      id: Number(from.slice(2, 4)) * 10000 + 17 + i * 23, status: i === 15 ? 'In review' : 'Paid', place, country, from, to, purpose, centre: pick(['4400', '4410', '4420']),
      costs: [
        { type: pick(['Train', 'Flight']), date: from, amount: Math.round(60 + r() * 240) + 0.5, paid: pick(['me', 'card']) },
        { type: 'Hotel', date: to, amount: nights * Math.round(70 + r() * 60), paid: pick(['me', 'me', 'card']) },
        ...r() < 0.5 ? [{ type: 'Taxi', date: to, amount: Math.round(14 + r() * 30) + 0.8, paid: 'me' }] : [],
      ],
      meals: Array.from({ length: nights }, (_, n) => `${plus(from, n + 1)} breakfast`),
    }
  })
  const special = [
    {
      id: 260404, status: 'Returned', place: 'Aarhus', country: 'Denmark', from: '2026-10-06', to: '2026-10-08', purpose: 'Meeting of the reading room group', centre: '4420',
      costs: [
        { type: 'Train', date: '2026-10-06', amount: 96, paid: 'me' }, { type: 'Other', text: 'City map', date: '2026-10-06', amount: 8.5, paid: 'me' },
        { type: 'Hotel', date: '2026-10-08', amount: 267, paid: 'me' }, { type: 'Taxi', date: '2026-10-08', amount: 23.4, paid: 'me' },
      ],
      meals: ['2026-10-07 breakfast', '2026-10-08 breakfast', '2026-10-07 lunch'],
      note: 'The hotel bill says €276.00, not €267.00. The city map is not a travel cost, please take it out. Everything else is fine.',
    },
    {
      id: 260437, status: 'Draft', place: 'Malmö', country: 'Sweden', from: '2026-11-24', to: '2026-11-25', purpose: 'Visit to the city archive', centre: '4400', costs: [], meals: [],
    },
  ]
  return [...old, ...special].map(one => ({ ...one, costs: one.costs.map(cost => ({ text: '', receipt: `${cost.type.toLowerCase().replaceAll(' ', '-')}.pdf`, ...cost })), remark: '', note: one.note || '' }))
}
