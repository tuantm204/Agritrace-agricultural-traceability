// Validate phía FE (BE vẫn kiểm tra lại): trả về chuỗi lỗi hoặc null.
export function validateSplit(parentQuantity, childQuantities) {
  if (!childQuantities.length) return 'Cần ít nhất một lô con.'
  if (childQuantities.some((q) => !(Number(q) > 0))) return 'Số lượng mỗi lô con phải lớn hơn 0.'
  const sum = childQuantities.reduce((s, q) => s + Number(q), 0)
  if (sum > Number(parentQuantity)) return `Tổng số lượng lô con (${sum}) vượt quá lô cha (${parentQuantity}).`
  return null
}

// sources: [{ batchId, quantity }], batchMap: { [batchId]: batch }
export function validateMerge(sources, batchMap) {
  if (sources.length < 2) return 'Cần chọn ít nhất 2 lô nguồn.'
  const ids = sources.map((s) => s.batchId)
  if (new Set(ids).size !== ids.length) return 'Không được chọn trùng lô nguồn.'
  const products = new Set(ids.map((id) => batchMap[id]?.productId))
  if (products.size > 1) return 'Các lô không cùng loại sản phẩm.'
  for (const s of sources) {
    if (!(Number(s.quantity) > 0)) return 'Số lượng lấy từ mỗi lô phải lớn hơn 0.'
    if (Number(s.quantity) > Number(batchMap[s.batchId]?.quantity)) {
      return `Lô ${batchMap[s.batchId]?.batchCode}: số lượng vượt quá lượng hiện có.`
    }
  }
  return null
}
