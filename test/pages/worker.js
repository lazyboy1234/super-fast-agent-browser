// Works as a plain, a shared and a service worker.
const say = port => port.postMessage(navigator.userAgent)
self.onmessage = event => say(event.source || self)
self.onconnect = event => say(event.ports[0])
