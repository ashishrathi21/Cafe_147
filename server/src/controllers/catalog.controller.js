import { createCategory, createProduct, listCategories, listProducts, updateCategory, updateProduct } from '../services/catalog.service.js'
import { asyncHandler } from '../utils/money.js'

export const getCategories = asyncHandler(async (req, res) => {
  const categories = await listCategories()
  res.json({ categories })
})

export const postCategory = asyncHandler(async (req, res) => {
  const category = await createCategory(req.validatedBody)
  res.status(201).json({ category })
})

export const patchCategory = asyncHandler(async (req, res) => {
  const category = await updateCategory(req.params.id, req.validatedBody)
  res.json({ category })
})

export const getProducts = asyncHandler(async (req, res) => {
  const products = await listProducts({
    activeOnly: req.query.active === 'true',
    lowStockOnly: req.query.lowStock === 'true',
  })
  res.json({ products })
})

export const getPublicMenu = asyncHandler(async (req, res) => {
  const products = await listProducts({ publicOnly: true })
  res.json({ products })
})

export const postProduct = asyncHandler(async (req, res) => {
  const product = await createProduct(req.validatedBody)
  res.status(201).json({ product })
})

export const patchProduct = asyncHandler(async (req, res) => {
  const product = await updateProduct(req.params.id, req.validatedBody)
  res.json({ product })
})
