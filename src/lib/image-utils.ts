"use client";

export async function compressImageFile(
  file: File,
  maxDimension = 1600,
  quality = 0.82
): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Selecione um arquivo de imagem válido.");
  }

  // GIFs pequenos preservam animação sem passar pelo canvas
  if (file.type === "image/gif" && file.size <= 1_200_000) {
    return fileToDataUrl(file);
  }

  const bitmap = await loadImageElement(file);
  const scale = Math.min(
    1,
    maxDimension / Math.max(bitmap.naturalWidth || 1, bitmap.naturalHeight || 1)
  );
  const width = Math.max(1, Math.round(bitmap.naturalWidth * scale));
  const height = Math.max(1, Math.round(bitmap.naturalHeight * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return fileToDataUrl(file);
  }
  ctx.drawImage(bitmap, 0, 0, width, height);

  let dataUrl = canvas.toDataURL("image/webp", quality);
  if (!dataUrl.startsWith("data:image/webp")) {
    dataUrl = canvas.toDataURL("image/jpeg", quality);
  }
  if (dataUrl.length > 1_600_000) {
    dataUrl = canvas.toDataURL("image/jpeg", 0.65);
  }
  return dataUrl;
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("Falha ao ler imagem."));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Não foi possível decodificar a imagem."));
    };
    img.src = url;
  });
}
