import {
  Replica,
  seed,
  read,
  serialize,
  decode,
  data,
  palette,
  blank,
  type Fields,
  type Point,
  type Note,
} from './core.ts'
import { $, save, esc as e } from './ui.ts'
import { sync } from './store.ts'
const id = () => crypto.randomUUID(),
  replica = new Replica(id(), seed())
const view = $('viewport'),
  world = $('world'),
  query = $<HTMLInputElement>('query'),
  edit = $<HTMLDialogElement>('edit'),
  bin = $<HTMLDialogElement>('bin')
const text = $<HTMLTextAreaElement>('text'),
  tag = $<HTMLInputElement>('tag'),
  parent = $<HTMLSelectElement>('parent'),
  file = $<HTMLInputElement>('file')
let zoom = 1,
  x = 0,
  y = 0,
  paused = false,
  dirty = false,
  seq = 0,
  timer = 0,
  busy = 0
let channel: BroadcastChannel | undefined
let drag:
  | { target: string; px: number; py: number; origin: Point; moved: boolean; id: number }
  | undefined
let editing = '',
  base: Note | undefined,
  color: Fields['color'] = 'lemon',
  spot: Point = [0, 0]
function notice(s: string) {
  $('toast').hidden = false
  $('toast').textContent = s
  clearTimeout(timer)
  timer = window.setTimeout(() => ($('toast').hidden = true), 3500)
}
const live = () => Object.entries(replica.state).filter(([, n]) => !n.deleted.value)
const visible = () =>
  live().filter(([, n]) =>
    (n.text.value + ' ' + n.tag.value).toLowerCase().includes(query.value.trim().toLowerCase()),
  )
function transform() {
  world.style.transform = `translate(${x}px,${y}px) scale(${zoom})`
  view.style.backgroundPosition = x + 'px ' + y + 'px'
  view.style.backgroundSize = 24 * zoom + 'px ' + 24 * zoom + 'px'
  $('fit').textContent = Math.round(zoom * 100) + '%'
}
function fit() {
  const positions = visible().map(([, n]) => n.pos.value)
  const xs = positions.map((p) => p[0]),
    ys = positions.map((p) => p[1])
  if (!xs.length) {
    zoom = 1
    x = view.clientWidth / 2
    y = view.clientHeight / 2
    transform()
    return
  }
  const left = Math.min(...xs),
    top = Math.min(...ys),
    w = Math.max(...xs) - left + 224,
    h = Math.max(...ys) - top + 188
  zoom = Math.max(0.08, Math.min(1.35, (view.clientWidth - 66) / w, (view.clientHeight - 170) / h))
  x = (view.clientWidth - w * zoom) / 2 - left * zoom
  y = (view.clientHeight - h * zoom) / 2 - top * zoom + 13
  transform()
}
const center = (px = view.clientWidth / 2, py = view.clientHeight / 2): Point => [
  (px - x) / zoom,
  (py - y) / zoom,
]
function scale(z: number, px = view.clientWidth / 2, py = view.clientHeight / 2) {
  const [a, b] = center(px, py)
  zoom = Math.min(2.8, Math.max(0.08, z))
  x = px - a * zoom
  y = py - b * zoom
  transform()
}
function links() {
  const items = new Map(visible())
  const paths: string[] = []
  for (const [, n] of items) {
    const from = items.get(n.parent.value)
    if (!from || from === n) continue
    const [a, b] = from.pos.value,
      [c, d] = n.pos.value
    const start = a + 112,
      end = c + 112
    paths.push(
      `<path d="M${start} ${b + 94} C${(start + end) / 2} ${b + 94} ${(start + end) / 2} ${d + 94} ${end} ${d + 94}"/>`,
    )
  }
  $('links').innerHTML = paths.join('')
}
function render() {
  if (drag) return
  const rows = visible()
  $('notes').innerHTML = rows
    .map(([key, n]) => {
      const f = data(n),
        [title, ...rest] = f.text.split('\n')
      const angle = (((key.charCodeAt(0) * 7) % 5) - 2) * 0.85
      return `<button class="note ${f.color}" data-key="${key}" style="left:${f.pos[0]}px;top:${f.pos[1]}px;--angle:${angle}deg"><span>${e(f.tag || '灵感')}</span><b>${e(title || '未命名')}</b><em>${e(rest.join('\n'))}</em></button>`
    })
    .join('')
  links()
  $('undo').toggleAttribute('disabled', !replica.history.length)
  $('trash').textContent = '回收站 ' + (Object.keys(replica.state).length - live().length)
  if (bin.open) showTrash()
  if (!rows.length) $('tips').textContent = query.value ? '没有匹配的便签' : '按 N 创建第一张便签'
  else $('tips').textContent = '拖动画布与便签　 /　 点击编辑　 /　 双击空白新建　 /　 N 新建'
}
async function persist(first = false) {
  dirty = true
  if (paused) {
    $('status').textContent = '已暂停 · 更改暂存'
    return
  }
  const token = ++seq
  busy++
  $('status').textContent = '保存中…'
  try {
    const state = await sync(replica.state)
    if (!paused) {
      replica.merge(state)
      if (token === seq) {
        dirty = false
        $('status').textContent = channel ? '● 已保存 · 同步中' : '● 已保存'
        render()
        if (first) fit()
      }
      channel?.postMessage(state)
    }
  } catch {
    $('status').textContent = '仅在内存'
    notice('存储不可用，请导出快照保存')
    channel?.postMessage(replica.state)
  } finally {
    busy--
  }
}
function changed() {
  render()
  void persist()
}
try {
  channel = new BroadcastChannel('papermesh-project-v1')
  channel.onmessage = (ev) => {
    if (paused) return
    try {
      replica.merge(decode(ev.data))
      render()
    } catch {
      notice('无法合并其他页面的快照')
    }
  }
} catch {}
window.addEventListener('beforeunload', (ev) => {
  if (dirty || busy) {
    ev.preventDefault()
    ev.returnValue = true
  }
})
$('sync').onclick = () => {
  paused = !paused
  $('sync').textContent = paused ? '恢复并合并' : '暂停同步'
  if (paused) {
    $('status').textContent = '同步已暂停'
    notice('临时离线。恢复同步或导出快照后再关闭。')
  } else void persist()
}
function colors() {
  $('colors').innerHTML = palette
    .map(
      (p, i) =>
        `<button class="${p}" aria-label="${['黄', '绿', '粉', '蓝', '紫', '白'][i]}色" aria-pressed="${p === color}"></button>`,
    )
    .join('')
  $('colors')
    .querySelectorAll('button')
    .forEach(
      (b, i) =>
        (b.onclick = () => {
          color = palette[i]
          colors()
        }),
    )
}
function open(key = '', p = center()) {
  editing = key
  base = replica.state[key]
  const n = base
    ? data(base)
    : blank(
        '',
        [p[0] - 112 + Math.random() * 35, p[1] - 94 + Math.random() * 30],
        palette[live().length % 6],
      )
  color = n.color
  spot = n.pos
  tag.value = n.tag
  text.value = n.text
  parent.replaceChildren(new Option('不连线', ''))
  for (const [k, f] of live())
    if (key !== k) parent.add(new Option(f.text.value.split('\n')[0].slice(0, 26) || '未命名', k))
  parent.value = n.parent
  $('remove').hidden = !key
  $('warning').textContent = ''
  colors()
  edit.showModal()
  text.focus()
}
$('save').onclick = () => {
  if (!text.value.trim()) {
    $('warning').textContent = '请先写点内容。'
    return
  }
  const fields = { text: text.value, tag: tag.value.trim(), color, parent: parent.value || '' }
  try {
    if (base) {
      const now = replica.state[editing]
      if (now.deleted.value) {
        $('warning').textContent = '这张便签已被删除。请复制内容后关闭。'
        return
      }
      const patch: Partial<Fields> = {}
      for (const k of ['text', 'tag', 'color', 'parent'] as const) {
        if (fields[k] === base[k].value) continue
        if (now[k].value !== base[k].value && now[k].value !== fields[k]) {
          $('warning').textContent = '其他页面也编辑了同一字段。请复制草稿后重新打开查看。'
          return
        }
        Object.assign(patch, { [k]: fields[k] })
      }
      replica.edit(editing, patch)
    } else replica.edit(id(), { ...fields, deleted: false, pos: spot })
    query.value = ''
    edit.close()
    changed()
  } catch (err) {
    $('warning').textContent = String(err)
  }
}
$('remove').onclick = () => {
  replica.edit(editing, { deleted: true })
  edit.close()
  changed()
}
function showTrash() {
  const rows = Object.entries(replica.state).filter(([, n]) => n.deleted.value)
  $('dead').innerHTML =
    rows
      .map(([k, n]) => `<button data-id="${k}">恢复　${e(n.text.value.slice(0, 20))}</button>`)
      .join('') || '<p>回收站为空</p>'
  $('dead')
    .querySelectorAll('button')
    .forEach(
      (b) =>
        (b.onclick = () => {
          replica.edit(b.dataset.id!, { deleted: false })
          query.value = ''
          changed()
          fit()
        }),
    )
}
$('trash').onclick = () => {
  showTrash()
  bin.showModal()
}
$('add').onclick = () => open()
function undo() {
  const result = replica.undo()
  if (result === 'ok') changed()
  else if (result === 'conflict') {
    notice('内容已被其他页面更改，本次撤销已跳过。')
    render()
  }
}
$('undo').onclick = undo
document
  .querySelectorAll<HTMLButtonElement>('.close')
  .forEach((b) => (b.onclick = () => b.closest('dialog')!.close()))
$('backup').onclick = () => $<HTMLDialogElement>('files').showModal()
$('out').onclick = () => save('papermesh.json', serialize(replica.state), 'application/json')
$('md').onclick = () =>
  save(
    'papermesh.md',
    visible()
      .map(
        ([, n]) =>
          '## ' + n.text.value.replaceAll('<', '&lt;') + '\n\n' + n.tag.value.replaceAll('<', '&lt;'),
      )
      .join('\n\n'),
  )
$('load').onclick = () => file.click()
file.onchange = async () => {
  const f = file.files?.[0]
  if (!f) return
  try {
    if (f.size > 12000000) throw Error('文件过大')
    replica.merge(read(await f.text()))
    query.value = ''
    changed()
    fit()
    notice('合并完成')
  } catch (err) {
    notice('导入失败 · ' + String(err))
  }
  file.value = ''
  $<HTMLDialogElement>('files').close()
}

const listMode = () => document.body.classList.contains('reading')
function switchLayout() {
  document.body.classList.toggle('reading')
  $('layout').textContent = listMode() ? '切换画布' : '列表'
  if (!listMode()) fit()
}
$('layout').onclick = switchLayout
if (innerWidth < 600) switchLayout()
view.onclick = (ev) => {
  if (!listMode()) return
  const key = (ev.target as HTMLElement).closest<HTMLElement>('.note')?.dataset.key
  if (key) open(key)
}
view.onpointerdown = (ev) => {
  if (listMode()) return
  if (ev.button !== 0 || drag) return
  const el = (ev.target as Element).closest<HTMLElement>('.note'),
    target = el?.dataset.key ?? ''
  drag = {
    target,
    px: ev.clientX,
    py: ev.clientY,
    origin: target ? replica.state[target].pos.value : [x, y],
    moved: false,
    id: ev.pointerId,
  }
  view.setPointerCapture(ev.pointerId)
}
function dragPos(ev: PointerEvent): Point {
  const { target, origin, px, py } = drag!,
    d = target ? zoom : 1
  return [origin[0] + (ev.clientX - px) / d, origin[1] + (ev.clientY - py) / d]
}
view.onpointermove = (ev) => {
  if (!drag || ev.pointerId !== drag.id) return
  if (!drag.moved && Math.hypot(ev.clientX - drag.px, ev.clientY - drag.py) < 4) return
  drag.moved = true
  const [a, b] = dragPos(ev)
  if (drag.target) {
    const el = document.querySelector<HTMLElement>('[data-key="' + drag.target + '"]')!
    el.classList.add('moving')
    el.style.left = a + 'px'
    el.style.top = b + 'px'
  } else {
    x = a
    y = b
    transform()
  }
}
view.onpointerup = (ev) => {
  if (!drag || ev.pointerId !== drag.id) return
  const pos = dragPos(ev),
    { moved, target } = drag
  drag = undefined
  if (!target) {
    render()
    return
  }
  if (replica.state[target].deleted.value) {
    render()
    return
  }
  if (moved) {
    try {
      replica.edit(target, { pos })
      changed()
    } catch {
      notice('已到画布边缘')
      render()
    }
  } else {
    render()
    open(target)
  }
}
view.onpointercancel = () => {
  drag = undefined
  render()
}
view.ondblclick = (ev) => {
  if (listMode()) return
  if (!(ev.target as Element).closest('.note')) open('', center(ev.clientX, ev.clientY - view.offsetTop))
}
view.onwheel = (ev) => {
  if (listMode()) return
  ev.preventDefault()
  scale(zoom * Math.exp(-ev.deltaY * 0.001), ev.clientX, ev.clientY - view.offsetTop)
}
query.oninput = () => {
  render()
  fit()
}
$('more').onclick = () => scale(zoom * 1.2)
$('less').onclick = () => scale(zoom / 1.2)
$('home').onclick = $('fit').onclick = fit
document.onkeydown = (ev) => {
  if (edit.open && (ev.ctrlKey || ev.metaKey) && ev.key === 'Enter') {
    $('save').click()
    return
  }
  if (document.querySelector('dialog[open]') || ev.target === query) return
  if ((ev.ctrlKey || ev.metaKey) && ev.key === 'z') {
    ev.preventDefault()
    undo()
  } else if (ev.ctrlKey || ev.metaKey || ev.altKey) return
  else if (ev.key.toLowerCase() === 'n') {
    ev.preventDefault()
    open()
  } else if (ev.key === '0') fit()
  else if ((ev.key === 'Enter' || ev.key === ' ') && (ev.target as HTMLElement).dataset.key) {
    ev.preventDefault()
    open((ev.target as HTMLElement).dataset.key)
  }
}
window.addEventListener('resize', fit)
render()
fit()
void persist(true)
