export function getItemCategoryType(item) {
  if (item.type === 'GAMING') return 'GAMING'
  if (item.type === 'PRODUCT') {
    return ['FOOD', 'BEVERAGE', 'SNACK', 'CIGARETTE', 'OTHER'].includes(item.product?.category?.type)
      ? item.product.category.type
      : 'OTHER'
  }
  return 'OTHER'
}
