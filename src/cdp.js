// The wire to Chrome. Two ways in, one way to talk:
//   Pipe    a Chrome we started. No port is opened, and Chrome quits when we do.
//   Socket  a Chrome that is already running with remote debugging on.

class Wire {
  #id = 0
  #waiting = new Map()
  #listeners = new Set()
  #dropped = new Set()
  closed = false

  on(fn) {
    this.#listeners.add(fn)
    return () => this.#listeners.delete(fn)
  }

  send(method, params = {}, sessionId, timeout = 20000) {
    if (this.closed) return Promise.reject(Object.assign(new Error('the browser is closed'), { gone: true }))
    if (this.#dropped.has(sessionId)) return Promise.reject(Object.assign(new Error('the tab went away'), { gone: true }))
    const id = ++this.#id
    const message = JSON.stringify(sessionId ? { id, method, params, sessionId } : { id, method, params })
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#waiting.delete(id)
        reject(Object.assign(new Error(`no answer in ${timeout / 1000} s (${method})`), { timeout: true }))
      }, timeout)
      this.#waiting.set(id, { resolve, reject, timer, method, sessionId })
      this.write(message)
    })
  }

  receive(text) {
    const message = JSON.parse(text)
    if (message.id) {
      const call = this.#waiting.get(message.id)
      if (!call) return
      this.#waiting.delete(message.id)
      clearTimeout(call.timer)
      if (message.error) call.reject(Object.assign(new Error(message.error.message), { method: call.method }))
      else call.resolve(message.result)
      return
    }
    if (message.method === 'Target.detachedFromTarget') this.drop(message.params.sessionId)
    for (const fn of this.#listeners) fn(message.method, message.params, message.sessionId)
  }

  // A tab that goes away must not leave callers hanging.
  drop(sessionId) {
    if (sessionId) this.#dropped.add(sessionId)
    for (const [id, call] of this.#waiting) {
      if (sessionId && call.sessionId !== sessionId) continue
      clearTimeout(call.timer)
      this.#waiting.delete(id)
      call.reject(Object.assign(new Error(sessionId ? 'the tab went away' : 'the browser closed'), { gone: true }))
    }
  }

  end() {
    if (this.closed) return
    this.closed = true
    this.drop()
    for (const fn of this.#listeners) fn('closed')
  }
}

export class Pipe extends Wire {
  constructor(child) {
    super()
    const [, , , out, back] = child.stdio
    let rest = []
    back.on('data', chunk => {
      let from = 0
      for (let i = chunk.indexOf(0); i >= 0; i = chunk.indexOf(0, from)) {
        rest.push(chunk.subarray(from, i))
        const text = (rest.length > 1 ? Buffer.concat(rest) : rest[0]).toString()
        rest = []
        from = i + 1
        this.receive(text)
      }
      if (from < chunk.length) rest.push(chunk.subarray(from))
    })
    back.on('close', () => this.end())
    back.on('error', () => this.end())
    out.on('error', () => this.end())
    child.on('exit', () => this.end())
    this.write = message => out.write(message + '\0')
    this.close = () => { out.end(); back.destroy(); this.end() }
  }
}

export class Socket extends Wire {
  static open(url, timeout = 60000) {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url)
      const timer = setTimeout(() => { ws.close(); reject(new Error('Chrome did not accept the connection')) }, timeout)
      ws.onerror = () => { clearTimeout(timer); reject(new Error('could not reach Chrome')) }
      ws.onopen = () => {
        clearTimeout(timer)
        const wire = new Socket()
        wire.write = message => ws.send(message)
        wire.close = () => { ws.close(); wire.end() }
        ws.onmessage = event => wire.receive(event.data)
        ws.onclose = ws.onerror = () => wire.end()
        resolve(wire)
      }
    })
  }
}
