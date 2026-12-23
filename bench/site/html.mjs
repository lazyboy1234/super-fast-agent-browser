export const esc = text => String(text ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
export const money = n => `€${n.toFixed(2)}`
export const options = (list, chosen) => list.map(item => {
  const [value, label] = Array.isArray(item) ? item : [item, item]
  return `<option value="${esc(value)}"${String(value) === String(chosen) ? ' selected' : ''}>${esc(label)}</option>`
}).join('')

export const page = ({ site, home, title, nav, body, aside = '', foot = '', script = '', className = '' }) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}${title === site ? '' : ` | ${esc(site)}`}</title>
<link rel="stylesheet" href="/public/style.css">
</head>
<body class="${className}">
<header class="top"><a class="logo" href="${home}">${esc(site)}</a>
<nav aria-label="Main">${nav.map(([href, name]) => `<a href="${href}">${esc(name)}</a>`).join('')}</nav>${aside}</header>
<main>${body}</main>
<footer>${foot || `<p>© 2026 ${esc(site)}</p>`}</footer>
<script src="/public/hello.js"></script>${script && `<script type="module" src="/public/${script}"></script>`}
</body>
</html>`

// For the sites that bring their own look: only the skeleton.
export const bare = ({ title, css, body, script = '', className = '' }) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<link rel="stylesheet" href="/public/${css}">
</head>
<body class="${className}">
${body}
<script src="/public/hello.js"></script>${script && `<script type="module" src="/public/${script}"></script>`}
</body>
</html>`
