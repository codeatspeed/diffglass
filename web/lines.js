// A diff is read while it arrives. The app takes it in parts that end where a line ends.

const NEWLINE = 10

/// Reads `reader`, a stream's, to its end and yields its bytes in parts of whole lines. A part is
/// about `size` bytes at most unless one line is longer. Only the last may lack its line end.
export async function* wholeLines(reader, size = 1 << 18, first = size) {
  // The start of a line whose end has not arrived. One can be very long, so its pieces wait apart.
  let open = [], length = 0, limit = first
  const closed = piece => {
    if (!length) return piece
    const all = new Uint8Array(length + piece.length)
    let at = 0
    for (const p of [...open, piece]) { all.set(p, at); at += p.length }
    open = []
    length = 0
    return all
  }
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    for (let at = 0; at < value.length;) {
      const some = value.subarray(at, at + limit), end = some.lastIndexOf(NEWLINE) + 1
      if (end) { yield closed(some.subarray(0, end)); limit = size }
      if (end < some.length) {
        open.push(some.subarray(end))
        length += some.length - end
      }
      at += some.length
    }
  }
  if (length) yield closed(new Uint8Array(0))
}
