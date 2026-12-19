import { decode, join, type Board } from './core.ts'
function open() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('papermesh-project-v1', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('boards')
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
    req.onblocked = () => reject(Error('数据库占用'))
  })
}
// IndexedDB serializes write transactions across tabs. Always merge with the last
// durable version in the same transaction as the write.
export async function sync(board: Board) {
  const db = await open()
  try {
    return await new Promise<Board>((resolve, reject) => {
      const tx = db.transaction('boards', 'readwrite'),
        store = tx.objectStore('boards'),
        read = store.get('main')
      let merged: Board
      tx.oncomplete = () => resolve(merged)
      tx.onabort = () => reject(tx.error ?? Error('保存失败'))
      read.onsuccess = () => {
        try {
          merged = join(decode(read.result ?? {}), board)
          store.put(merged, 'main')
        } catch (error) {
          tx.abort()
          reject(error)
        }
      }
    })
  } finally {
    db.close()
  }
}
