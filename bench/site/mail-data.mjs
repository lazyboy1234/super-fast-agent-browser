// The mailbox of an office manager at a small interior design company.
import { FIRST, LAST, random, slug } from './seed.mjs'

const address = name => `${slug(name).replace('-', '.')}@example.com`
const person = (name, about) => ({ name, email: address(name), about })

export const ME = person('Ida Berger', 'Office')
export const FOLDERS = ['Inbox', 'Site visits', 'Suppliers', 'Staff', 'Newsletters', 'Archive', 'Sent', 'Trash']

const TEAM = [['Hugo Adler', 'Workshop'], ['Mina Dahl', 'Design'], ['Pavel Rossi', 'Design'], ['Tilda Evans', 'Accounts'], ['Noah Garcia', 'Workshop'], ['Clara Novak', 'Management']].map(([name, about]) => person(name, about))
const CLIENTS = ['Greta Olsen', 'Hugo Holm', 'Yusuf Turner', 'Ada Kaya', 'Bruno Silva', 'Elif Petrov', 'Rosa Jensen', 'Liam Fischer', 'Olga Ivanov'].map(name => person(name, 'Client'))
const SUPPLIERS = ['Cermak Timber', 'Bianchi Fabrics', 'Lopez Lighting', 'Meyer Paints', 'Quist Print Works'].map(name => ({ name, email: `${slug(name)}@example.com`, about: 'Supplier' }))
const NEWS = ['Timber Weekly', 'Good Office Club', 'Colour of the Month', 'Town Hall News'].map(name => ({ name, email: `${slug(name)}@example.com`, about: '' }))

const others = Array.from({ length: 40 }, (_, i) => person(`${FIRST[(i * 3 + 1) % 20]} ${LAST[(i * 7 + 2 + Math.floor(i / 20)) % 20]}`, ['Client', 'Neighbour', 'Craftsman', 'Applicant'][i % 4]))
export const CONTACTS = [...new Map([...TEAM, ...CLIENTS, ...SUPPLIERS, ...others].map(one => [one.email, one])).values()]

const PROJECTS = ['the Weir house', 'the library café', 'the dentist in Mill Lane', 'the school kitchen', 'the harbour office', 'the loft in Canal Street', 'the yoga studio', 'the bookshop']
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']

const CLIENT_TALK = [
  ['Colours for PROJECT', 'we looked at the samples again and would like to see the walls one shade lighter. The floor can stay as it is.', 'Could you send us two new variants this week?'],
  ['Question about the sofa fabric', 'is the grey fabric for PROJECT easy to clean? We have two children and a dog.', 'If not, we would rather take the darker one.'],
  ['Photos of PROJECT', 'the photographer was here on DAY and the pictures look great. I will send them as soon as I have them.', 'You may use them on your website.'],
  ['Parking for the van', 'the yard behind PROJECT is free again. Your people can park there from DAY on.', 'The code for the gate has not changed.'],
  ['Shelves in the hall', 'one shelf in PROJECT is a little loose. It is not urgent, but could somebody have a look the next time you are here?', 'Otherwise we are very happy with everything.'],
  ['Change of plan for PROJECT', 'we would like to keep the old cupboard after all. Please leave it where it is.', 'I hope this does not make too much trouble.'],
]
const SUPPLIER_TALK = [
  ['Order NUMBER is on its way', 'your order NUMBER leaves our warehouse on DAY.', 'The driver calls half an hour before he arrives.'],
  ['Order NUMBER confirmed', 'thank you for your order NUMBER. We expect to deliver it within ten working days.', 'You do not have to do anything.'],
  ['New price list', 'our new price list is valid from January. Most prices stay the same, some go up by three per cent.', 'Orders placed this year are not affected.'],
  ['Samples for PROJECT', 'the samples you asked for went out today with the normal post.', 'Please send back the ones you do not need.'],
]
const TEAM_TALK = [
  ['Keys for PROJECT', 'the spare keys for PROJECT are back in the top drawer.', 'Please write your name on the list when you take them.'],
  ['Who has the laser measure?', 'the laser measure is not in its box. I need it on DAY for PROJECT.', 'Can you ask around?'],
  ['Minutes of the meeting', 'here is the short version: PROJECT is on time, the van goes to the garage on DAY, and we need a new coffee machine.', 'Did I forget anything?'],
  ['Holiday in December', 'I would like to take the week before Christmas off. Hugo can stand in for me.', 'Is that all right?'],
  ['Hours for PROJECT', 'I have put in my hours for PROJECT, NUMBER is the job number.', 'The travel time is included.'],
  ['Lunch on DAY', 'we want to try the new place at the corner on DAY at half past twelve.', 'Shall we reserve a seat for you?'],
]
const MY_TALK = [
  ['Your appointment on DAY', 'we will be at PROJECT on DAY at nine o\'clock. It takes about two hours.', 'Please move the small furniture out of the way if you can.'],
  ['Invoice for PROJECT', 'our invoice NUMBER for PROJECT is in the post.', 'Please tell me if anything on it is unclear.'],
  ['Your question about PROJECT', 'thank you for your question. I have asked the workshop and will come back to you on DAY.', 'Have a good week.'],
]
const NEWS_TALK = [
  ['Five ideas for small rooms', 'light colours, one large mirror, furniture on legs: this week we show five small rooms that feel large.', 'Read more on our website.'],
  ['What is new this month', 'a visit to a sawmill, a talk about acoustics, and the dates of the trade fairs in spring.', 'You get this mail because you signed up for it.'],
  ['Roadworks in the old town', 'Canal Street stays closed until the end of the month. Deliveries are possible before nine.', 'The buses stop at the market instead.'],
]

const invoice = (number, month, net) => [`Invoice ${number}`, [
  `please find below our invoice ${number} for printing in ${month} 2026.`,
  `Net amount: €${net.toFixed(2)}`, `VAT 20%: €${(net * 0.2).toFixed(2)}`, `Total: €${(net * 1.2).toFixed(2)}`,
  'Payment within 30 days, please.',
]]
const print = SUPPLIERS[4]
const [greta, holm] = CLIENTS

// The mails the tasks are about, and the ones that look like them.
const SPECIAL = [
  ['2026-06-30T16:05', print, 'Suppliers', ...invoice(5507, 'June', 131)],
  ['2026-07-31T15:40', print, 'Suppliers', ...invoice(5521, 'July', 177)],
  ['2026-08-27T09:12', print, 'Suppliers', 'Reminder: invoice 5521', ['we have not seen a payment for invoice 5521 of 31 July yet. Total: €212.40', 'If you have paid in the last few days, please forget this mail.']],
  ['2026-08-31T15:22', print, 'Suppliers', ...invoice(5538, 'August', 80.5)],
  ['2026-09-14T10:31', print, 'Inbox', 'Offer for new business cards', ['500 business cards on thick paper, printed on both sides, would be €129.00 with VAT.', 'The offer is valid for four weeks.']],
  ['2026-09-30T14:58', print, 'Suppliers', ...invoice(5560, 'September', 284)],
  ['2026-10-02T08:47', print, 'Inbox', 'Corrected invoice 5563', ['we counted the flyers twice in September, sorry. This invoice replaces invoice 5560, please throw the old one away.', 'Invoice 5563 for printing in September 2026', 'Net amount: €253.00', 'VAT 20%: €50.60', 'Total: €303.60', 'Payment within 30 days, please.']],
  ['2026-10-30T15:31', print, 'Inbox', ...invoice(5587, 'October', 156)],
  ['2026-10-06T11:20', TEAM[3], 'Archive', 'Quist Print Works', ['who ordered the flyers at Quist Print Works? I need a name for the books.', 'No hurry.']],
  ['2026-09-08T09:15', greta, 'Site visits', 'Site visit in September', ['Wednesday at 14:00 is fine for us. The key is with the neighbour.', 'See you then!']],
  ['2026-11-12T17:26', greta, 'Inbox', 'When can you come?', ['the new windows are in, so you could come and measure the rooms now.', 'For the site visit we could offer Tuesday 24 November at 15:00 or Thursday 26 November at 10:00. Which one suits you?']],
  ['2026-11-13T12:03', greta, 'Inbox', 'Address for the invoice', ['please send the invoice to my work address from now on. It is the same street, number 40.', 'Thank you!']],
  ['2026-11-13T16:44', holm, 'Inbox', 'Site visit', ['thank you for coming yesterday. We will think about the colours over the weekend.', 'You will hear from us next week.']],
]

export function mail() {
  const r = random(1311)
  const pick = list => list[Math.floor(r() * list.length)]
  const usual = Array.from({ length: 236 }, (_, i) => {
    const age = i < 4 ? 0 : Math.floor((i - 3) * 1.05 + r() * 2)
    const day = new Date(Date.UTC(2026, 10, 16 - age))
    // Hardly anybody writes at the weekend.
    if (age && day.getUTCDay() % 6 === 0) day.setUTCDate(day.getUTCDate() - 2)
    const time = age ? `${String(8 + Math.floor(r() * 10)).padStart(2, '0')}:${String(Math.floor(r() * 60)).padStart(2, '0')}` : `0${8 + i % 2}:${10 + i * 11}`
    const mine = i % 9 === 4
    const [senders, talk, folder] = mine ? [CLIENTS, MY_TALK, 'Sent'] : pick([
      [CLIENTS, CLIENT_TALK, pick(['Inbox', 'Inbox', 'Archive'])], [CLIENTS, CLIENT_TALK, pick(['Inbox', 'Archive'])],
      [SUPPLIERS.slice(0, 4), SUPPLIER_TALK, pick(['Inbox', 'Suppliers', 'Suppliers'])],
      [TEAM, TEAM_TALK, pick(['Inbox', 'Inbox', 'Staff'])], [TEAM, TEAM_TALK, 'Inbox'],
      [NEWS, NEWS_TALK, pick(['Inbox', 'Newsletters'])],
    ])
    const slots = { PROJECT: pick(PROJECTS), DAY: pick(DAYS), NUMBER: String(20100 + Math.floor(r() * 800)) }
    const [subject, ...text] = pick(talk).map(line => line.replace(/PROJECT|DAY|NUMBER/g, word => slots[word]))
    const other = pick(senders)
    return [`${day.toISOString().slice(0, 10)}T${time}`, mine ? ME : other, age > 200 && folder === 'Inbox' ? 'Archive' : folder, subject, text, mine ? other : ME]
  })
  return [...usual, ...SPECIAL].sort((a, b) => a[0] < b[0] ? -1 : 1).map(([date, from, folder, subject, text, to = ME], i, all) => ({
    id: 3001 + i, date, folder, from: { name: from.name, email: from.email }, to: [{ name: to.name, email: to.email }], subject,
    text: [`Hello ${to.name.split(' ')[0]},`, ...text, from.name.includes(' ') && !from.about.startsWith('Supplier') && from.about ? from.name.split(' ')[0] : from.name].join('\n\n'),
    unread: folder === 'Inbox' && all.length - i < 9, starred: folder === 'Inbox' && r() < 0.06,
  }))
}
