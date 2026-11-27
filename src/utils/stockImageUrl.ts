/** Only server-issued opaque image references can be requested with authentication. */
export const getStockImageId = (imagePath: string): string =>
  /^\/api\/stock-center\/images\/([a-f0-9]{64})$/i.exec(imagePath)?.[1] ?? '';
