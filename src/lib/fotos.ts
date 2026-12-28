// Versión ligera de una foto de Cloudinary para mostrarla.
//
// Las fotos de jugadores se guardaron tal como salían del celular (3–5 MB).
// Esto pide a Cloudinary una copia cuadrada, centrada en la cara y comprimida
// (≈30–50 KB), sin tocar la original. Cada tamaño se genera una sola vez y
// queda en caché. URLs que no son de Cloudinary se devuelven igual.
export function fotoChica(url: string | null | undefined, tam = 200): string | null {
  if (!url) return null;
  const marca = "/image/upload/";
  const i = url.indexOf(marca);
  if (!url.includes("res.cloudinary.com") || i === -1) return url;

  const resto = url.slice(i + marca.length);
  // Si ya trae una transformación (p. ej. "c_fill,w_200/v123/..."), no se toca
  const primerSegmento = resto.split("/")[0];
  if (!/^v\d+$/.test(primerSegmento) && primerSegmento.includes("_")) return url;

  const t = `c_fill,g_face,w_${tam},h_${tam},q_auto,f_auto`;
  return url.slice(0, i + marca.length) + t + "/" + resto;
}
