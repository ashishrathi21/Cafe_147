import assert from 'node:assert/strict'
import test from 'node:test'
import { createProductSchema, updateProductSchema } from '../src/validators/catalog.validators.js'

const product = {
  categoryId: 'category-id',
  name: 'Veg sandwich',
  price: 120,
}

test('new product flags default off and accept explicit values', () => {
  const defaults = createProductSchema.parse(product)
  assert.equal(defaults.isVeg, false)
  assert.equal(defaults.isSpecial, false)
  assert.equal(defaults.stockTracked, false)
  assert.equal(defaults.stockQuantity, 0)

  const flagged = createProductSchema.parse({ ...product, isVeg: true, isSpecial: true })
  assert.equal(flagged.isVeg, true)
  assert.equal(flagged.isSpecial, true)
})

test('product updates can change menu flags independently', () => {
  const vegetarianUpdate = updateProductSchema.parse({ isVeg: true })
  assert.equal(vegetarianUpdate.isVeg, true)
  assert.equal(vegetarianUpdate.isSpecial, undefined)
  assert.equal(vegetarianUpdate.stockTracked, undefined)
  assert.equal(vegetarianUpdate.isActive, undefined)

  const specialUpdate = updateProductSchema.parse({ isSpecial: false })
  assert.equal(specialUpdate.isSpecial, false)
  assert.equal(specialUpdate.isVeg, undefined)
})
