import {
  createCategory,
  createCigaretteProduct,
  createProduct,
  deleteCategory,
  deleteCigaretteProduct,
  deleteOrArchiveProduct,
  listCategories,
  listCigaretteProducts,
  listProducts,
  updateCategory,
  updateCigaretteProduct,
  updateProduct,
} from "../services/catalog.service.js";
import { getBusinessSettings } from "../services/settings.service.js";
import { resolvePublicTable } from "../services/tables.service.js";
import { asyncHandler } from "../utils/money.js";

export const getCategories = asyncHandler(async (req, res) => {
  const categories = await listCategories();
  res.json({ categories });
});

export const postCategory = asyncHandler(async (req, res) => {
  const category = await createCategory(req.validatedBody, req.user.id);
  res.status(201).json({ category });
});

export const patchCategory = asyncHandler(async (req, res) => {
  const category = await updateCategory(
    req.params.id,
    req.validatedBody,
    req.user.id,
  );
  res.json({ category });
});

export const removeCategory = asyncHandler(async (req, res) => {
  const result = await deleteCategory(req.params.id, req.user.id);
  res.json(result);
});

export const getProducts = asyncHandler(async (req, res) => {
  const products = await listProducts({
    activeOnly: req.query.active === "true",
    counterOnly: req.query.counter === "true",
  });
  res.json({ products });
});

export const getPublicMenu = asyncHandler(async (req, res) => {
  const [settings, table, categories, products] = await Promise.all([
    getBusinessSettings(),
    req.query.table
      ? resolvePublicTable(req.query.table)
      : Promise.resolve(null),
    listCategories({ publicOnly: true }),
    listProducts({ publicOnly: true }),
  ]);
  res.json({
    businessName: settings.businessName || "Cafe 147",
    qrOrderingEnabled: settings.qrOrderingEnabled,
    table,
    categories,
    products,
  });
});

export const postProduct = asyncHandler(async (req, res) => {
  const product = await createProduct(req.validatedBody, req.user.id);
  res.status(201).json({ product });
});

export const patchProduct = asyncHandler(async (req, res) => {
  const product = await updateProduct(
    req.params.id,
    req.validatedBody,
    req.user.id,
  );
  res.json({ product });
});

export const removeProduct = asyncHandler(async (req, res) => {
  const result = await deleteOrArchiveProduct(req.params.id, req.user.id);
  res.json(result);
});

export const getCigarettes = asyncHandler(async (req, res) => {
  const products = await listCigaretteProducts();
  res.json({ products });
});

export const postCigarette = asyncHandler(async (req, res) => {
  const product = await createCigaretteProduct(req.validatedBody, req.user.id);
  res.status(201).json({ product });
});

export const patchCigarette = asyncHandler(async (req, res) => {
  const product = await updateCigaretteProduct(
    req.params.id,
    req.validatedBody,
    req.user.id,
  );
  res.json({ product });
});

export const removeCigarette = asyncHandler(async (req, res) => {
  const result = await deleteCigaretteProduct(req.params.id, req.user.id);
  res.json(result);
});
