import assert from 'node:assert/strict'
import test from 'node:test'
import { getItemCategoryType } from '../src/utils/category-type.js'

test('sales are bucketed by category type rather than category name', () => {
  assert.equal(getItemCategoryType({
    type: 'PRODUCT',
    product: { category: { name: 'Cold Drinks', type: 'BEVERAGE' } },
  }), 'BEVERAGE')
  assert.equal(getItemCategoryType({
    type: 'PRODUCT',
    product: { category: { name: 'Tobacco', type: 'CIGARETTE' } },
  }), 'CIGARETTE')
  assert.equal(getItemCategoryType({
    type: 'PRODUCT',
    product: { category: { name: 'Grocery', type: 'FOOD' } },
  }), 'FOOD')
  assert.equal(getItemCategoryType({
    type: 'PRODUCT',
    product: { category: { name: 'Anything', type: 'OTHER' } },
  }), 'OTHER')
})
