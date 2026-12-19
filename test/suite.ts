import test from 'node:test'
import assert from 'node:assert/strict'
import { Replica, seed, join, decode, read, serialize, blank } from '../src/core.ts'
const pair = () => [new Replica('Alice', seed()), new Replica('Bob', seed())]
test('two writers, independent fields', () => {
  const [a, b] = pair()
  a.edit('a', { text: 'Coffee' })
  b.edit('a', { pos: [2, 4] })
  a.merge(b.state)
  assert.equal(a.state.a.text.value, 'Coffee')
  assert.deepEqual(a.state.a.pos.value, [2, 4])
})
test('ties resolve deterministically', () => {
  const [a, b] = pair()
  a.edit('a', { text: 'X' })
  b.edit('a', { text: 'Y' })
  assert.equal(join(a.state, b.state).a.text.value, 'Y')
})
test('concurrent delete and edit', () => {
  const [a, b] = pair()
  a.edit('a', { deleted: true })
  b.edit('a', { text: 'Y' })
  b.merge(a.state)
  assert.equal(b.state.a.deleted.value, true)
  b.edit('a', { deleted: false })
  a.merge(b.state)
  assert.equal(a.state.a.deleted.value, false)
  assert.equal(a.state.a.text.value, 'Y')
})
test('conditional undo protects remote fields', () => {
  const [a, b] = pair()
  a.edit('a', { text: 'Old' })
  b.merge(a.state)
  b.edit('a', { text: 'Other' })
  a.merge(b.state)
  assert.equal(a.undo(), 'conflict')
  assert.equal(a.state.a.text.value, 'Other')
})
test('repeat undo', () => {
  const [a] = pair(),
    initial = a.state.a.text.value
  a.edit('a', { text: 'A' })
  a.edit('a', { text: 'B' })
  a.undo()
  assert.equal(a.state.a.text.value, 'A')
  a.undo()
  assert.equal(a.state.a.text.value, initial)
})
test('undo creation after move', () => {
  const a = new Replica('AAA')
  a.edit('x', blank('x', [0, 0]))
  a.edit('x', { pos: [3, 4] })
  a.undo()
  a.undo()
  assert.equal(a.state.x.deleted.value, true)
})
test('snapshots round trip', () => assert.deepEqual(seed(), read(serialize(seed()))))
test('reject corrupt data', () => {
  const x = seed()
  x.a.pos.value = [Infinity, 0]
  assert.throws(() => decode(x))
  assert.throws(() => decode(JSON.parse('{"__proto__":{}}')))
  assert.throws(() => read('{}'))
})
test('300 randomized partitions, duplicate deliveries and shuffled joins', () => {
  let s = 72871
  function rnd(n: number) {
    s = (s * 16807) % 2147483647
    return s % n
  }
  for (let i = 0; i < 300; i++) {
    const [a, b, c] = [...pair(), new Replica('Carol', seed())],
      all = [a, b, c]
    for (let j = 0; j < 25; j++) {
      const writer = all[rnd(3)]
      if (rnd(5) === 0) writer.merge(all[rnd(3)].state)
      else
        writer.edit(
          'abc'[rnd(3)],
          [{ text: 'w' + rnd(40) }, { deleted: !!rnd(2) }, { tag: 't' + rnd(3) }][rnd(3)],
        )
    }
    const expected = join(join(a.state, b.state), c.state)
    assert.deepEqual(expected, join(c.state, join(b.state, a.state)))
    assert.deepEqual(join(expected, expected), expected)
    a.merge(c.state)
    b.merge(a.state)
    a.merge(b.state)
    c.merge(a.state)
    assert.deepEqual(a.state, b.state)
    assert.deepEqual(c.state, expected)
  }
})
