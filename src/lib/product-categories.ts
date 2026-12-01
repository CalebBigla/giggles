/** Giggles product categories; the database rejects any other value on new writes. */
export const PRODUCT_CATEGORIES = ["Newborn", "Small", "Medium", "Large", "XL", "Pants", "Wipes"] as const;
export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number];
