// Storage in the Worker is limited (1GB on the free plan), and photos straight from
// a camera are far larger than any screen needs. Heavy ones are resized before upload.
const LONGEST_SIDE = 1600;
const HEAVY = 400 * 1024;

export async function shrinkPhoto(file: File): Promise<File> {
  if (file.size <= HEAVY || /\.gif$/i.test(file.name)) return file;
  try {
    const image = await createImageBitmap(file);
    const scale = Math.min(1, LONGEST_SIDE / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    const g = canvas.getContext("2d")!;
    g.fillStyle = "white"; // JPEG has no transparency
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.drawImage(image, 0, 0, canvas.width, canvas.height);
    image.close();
    const small = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.85));
    // The name stays: it is what links the photo to its item. Browsers read the content, not the ending.
    return small && small.size < file.size ? new File([small], file.name, { type: "image/jpeg" }) : file;
  } catch {
    return file; // a format this browser cannot open is uploaded as it is
  }
}
