/** True when an existing item's price moves. A new item has no "before", so it isn't a change. */
export const priceChanged = (before: { price: number } | null, after: number): boolean => !!before && before.price !== after;
