// Food and Snacks are presented as a single "Food & Snacks" bucket across the
// dashboard, reports, ledger and exports, while the underlying menu categories
// keep their original FOOD / SNACK type.
export const FOOD_SNACK_BUCKET = 'FOOD_SNACK'

export const SALES_BUCKET_LABELS = {
  GAMING: 'Gaming',
  FOOD_SNACK: 'Food & Snacks',
  BEVERAGE: 'Beverages',
  CIGARETTE: 'Cigarettes',
  OTHER: 'Other',
}

export function getItemCategoryType(item) {
  if (item.type === 'GAMING') return 'GAMING'
  if (item.type === 'PRODUCT') {
    return ['FOOD', 'BEVERAGE', 'SNACK', 'CIGARETTE', 'OTHER'].includes(item.product?.category?.type)
      ? item.product.category.type
      : 'OTHER'
  }
  return 'OTHER'
}

export function getItemSalesBucket(item) {
  const type = getItemCategoryType(item)
  return type === 'FOOD' || type === 'SNACK' ? FOOD_SNACK_BUCKET : type
}

export function getSalesBucketLabel(bucket) {
  return SALES_BUCKET_LABELS[bucket] || bucket
}

// Maps a report/export category slug to the sales bucket it represents.
export function categorySlugToBucket(slug) {
  if (!slug || slug === 'overall') return null
  if (slug === 'food-snack') return FOOD_SNACK_BUCKET
  return slug.toUpperCase()
}
