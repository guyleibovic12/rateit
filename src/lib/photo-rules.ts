// What counts as a photo, for the browser and the server alike.
export const MAX_IMAGE_SIZE = 15 * 1024 * 1024;
export const isImageName = (name: string) => /\.(jpe?g|png|webp|gif|avif|bmp)$/i.test(name);
