export const palette = ['lemon', 'mint', 'rose', 'sky', 'lilac', 'paper'] as const
export type Point = [number, number]
export type Fields = {
  text: string
  pos: Point
  color: (typeof palette)[number]
  tag: string
  deleted: boolean
  parent: string
}
type Key = keyof Fields
type Register<K extends Key> = { value: Fields[K]; clock: number; actor: string }
export type Note = { [K in Key]: Register<K> }
export type Board = Record<string, Note>
const keys: Key[] = ['text', 'pos', 'color', 'tag', 'deleted', 'parent']
type Stamp = { clock: number; actor: string; value: unknown }
const sort = (a: Stamp, b: Stamp) =>
  a.clock - b.clock ||
  (a.actor === b.actor ? 0 : a.actor > b.actor ? 1 : -1) ||
  (JSON.stringify(a.value) === JSON.stringify(b.value)
    ? 0
    : JSON.stringify(a.value) > JSON.stringify(b.value)
      ? 1
      : -1)
const idOk = (id: unknown) =>
  typeof id === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(id) && !Object.hasOwn(Object.prototype, id)
export function decode(input: unknown): Board {
  const x = input as any
  if (!x || typeof x !== 'object' || Array.isArray(x) || Object.keys(x).length > 1500)
    throw Error('画板格式错误或超过 1500 张便签')
  const out: Board = {}
  for (const [id, n] of Object.entries(x) as [string, any][]) {
    if (!idOk(id) || !n) throw Error('便签标识无效')
    out[id] = Object.fromEntries(
      keys.map((k) => {
        const { value: v, clock, actor } = n[k] ?? {}
        if (!idOk(actor) || !Number.isSafeInteger(clock) || clock < 0 || clock >= 1e12)
          throw Error('版本号无效')
        const valid =
          k === 'pos'
            ? Array.isArray(v) &&
              v.length === 2 &&
              v.every((t) => Number.isFinite(t) && Math.abs(t) <= 1e6)
            : k === 'deleted'
              ? typeof v === 'boolean'
              : k === 'color'
                ? palette.includes(v)
                : k === 'parent'
                  ? v === '' || idOk(v)
                  : typeof v === 'string' && v.length <= (k === 'tag' ? 24 : 2000)
        if (!valid) throw Error('无效字段 ' + k)
        return [k, { value: v, actor, clock }]
      }),
    ) as Note
  }
  return out
}
export function join(a: Board, b: Board): Board {
  const out = { ...a }
  for (const [id, n] of Object.entries(b)) {
    const old = a[id]
    out[id] = !old
      ? n
      : (Object.fromEntries(keys.map((k) => [k, sort(old[k], n[k]) >= 0 ? old[k] : n[k]])) as Note)
  }
  if (Object.keys(out).length > 1500) throw Error('超过 1500 张便签上限')
  return out
}
export function data(n: Note): Fields {
  return Object.fromEntries(keys.map((k) => [k, n[k].value])) as Fields
}
export function serialize(board: Board) {
  return JSON.stringify({ format: 'papermesh/1', notes: board })
}
export function read(text: string): Board {
  const raw = JSON.parse(text)
  if (raw?.format !== 'papermesh/1') throw Error('请使用 PaperMesh 快照')
  return decode(raw.notes)
}
export class Replica {
  actor: string
  state: Board = {}
  clock = 0
  history: { id: string; prior: Note | undefined; after: Note; changed: Key[] }[] = []
  constructor(actor: string, initial: Board = {}) {
    if (!idOk(actor)) throw Error('节点标识无效')
    this.actor = actor
    this.merge(initial)
  }
  merge(remote: Board) {
    this.state = join(this.state, remote)
    for (const note of Object.values(remote))
      for (const key of keys) this.clock = Math.max(this.clock, note[key].clock)
  }
  edit(id: string, patch: Partial<Fields>, remember = true) {
    if (!idOk(id)) throw Error('便签标识无效')
    const prior = this.state[id],
      changed = keys.filter(
        (k) =>
          Object.hasOwn(patch, k) &&
          (!prior || JSON.stringify(patch[k]) !== JSON.stringify(prior[k].value)),
      )
    if (!changed.length) return false
    const clock = ++this.clock
    const after = decode({
      [id]: {
        ...prior,
        ...Object.fromEntries(changed.map((k) => [k, { value: patch[k], clock, actor: this.actor }])),
      },
    })[id]
    this.state = join(this.state, { [id]: after })
    if (remember) {
      this.history.push({ id, prior, after, changed })
      if (this.history.length > 100) this.history.shift()
    }
    return true
  }
  undo() {
    const last = this.history.pop()
    if (!last) return 'empty'
    const { id, prior, after, changed } = last,
      current = this.state[id]
    if (
      changed.some((k) => sort(current[k], after[k]) !== 0) ||
      sort(current.deleted, after.deleted) !== 0
    )
      return 'conflict'
    this.edit(
      id,
      prior ? Object.fromEntries(changed.map((k) => [k, prior[k].value])) : { deleted: true },
      false,
    )
    // Rebase only the local history entries whose expected stamp was restored by this undo.
    if (prior)
      for (const item of this.history) {
        if (item.id !== id) continue
        for (const k of changed)
          if (sort(item.after[k], prior[k]) === 0) item.after = { ...item.after, [k]: this.state[id][k] }
      }
    return 'ok'
  }
}
export const blank = (
  text: string,
  pos: Point,
  color: Fields['color'] = 'lemon',
  tag = '',
  parent = '',
): Fields => ({ text, pos, color, tag, parent, deleted: false })
export function seed() {
  const r = new Replica('atelier')
  const items = [
    blank('城市声音地图\n把日常里忽略的声音，做成一张可以听的散步地图。', [18, 98], 'lemon', '项目想法'),
    blank('01　沿河散步\n清晨录下水声、渡船和桥上第一班车。', [312, 6], 'mint', '田野录音', 'a'),
    blank('02　收集故事\n邀请三位老店主，聊聊他们记得的街道。', [312, 252], 'rose', '人物采访', 'a'),
    blank('声音明信片\n每段音频配一张手绘地标，打印一套带走。', [620, 54], 'lilac', '视觉设计', 'b'),
    blank('周末试听会\n把耳机带到旧书店，观察大家怎样挑选路线。', [620, 310], 'sky', '线下测试', 'c'),
    blank(
      '交付清单\n□  声音素材授权\n□  移动端播放页\n□  线下展签打样',
      [910, 161],
      'paper',
      '发布准备',
      'd',
    ),
  ]
  items.forEach((item, i) => r.edit('abcdef'[i], item, false))
  return r.state
}
