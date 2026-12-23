// What all the generated data shares. Same seed, same data, on every machine.
export const TODAY = '2026-11-16'

export function random(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

export const FIRST = ['Ada', 'Bruno', 'Clara', 'Dario', 'Elif', 'Felix', 'Greta', 'Hugo', 'Irena', 'Jakub', 'Katja', 'Liam', 'Mina', 'Noah', 'Olga', 'Pavel', 'Rosa', 'Sven', 'Tilda', 'Yusuf']
export const LAST = ['Adler', 'Bianchi', 'Cermak', 'Dahl', 'Evans', 'Fischer', 'Garcia', 'Holm', 'Ivanov', 'Jensen', 'Kaya', 'Lopez', 'Meyer', 'Novak', 'Olsen', 'Petrov', 'Quist', 'Rossi', 'Silva', 'Turner']
