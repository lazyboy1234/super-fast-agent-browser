const $ = selector => document.querySelector(selector)
const post = (path, data) => fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) })
const save = (name, data = {}) => post('/save/' + name, data)
