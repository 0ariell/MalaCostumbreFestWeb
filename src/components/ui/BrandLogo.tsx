/**
 * El logo de la marca (Mala Costumbre) en AVIF y WebP a 3 anchos (plan de escalado F4.6). La pantalla de carga y la
 * portada declaran el mismo `sizes` para el ancho del celular o de la compu: así el navegador elige el MISMO archivo en
 * las dos y lo baja una sola vez (antes bajaba 620 y 840: 221 KB; ahora uno solo, 36–65 KB en AVIF).
 * Un logo subido desde "Editar la web" no es este: va como imagen común.
 */
const SET = (ext: string) => [480, 640, 960].map((w) => `/brand/logo-alfa-${w}.${ext} ${w}w`).join(', ');

/** ¿Es el logo de la marca que vive en /brand (cualquiera de sus tamaños o formatos)? */
export const isBrandLogo = (url: string | undefined) => !!url && /^\/brand\/logo-alfa(-\d+)?\.(webp|png|avif)$/.test(url);

/**
 * Ancho del logo en la portada: celular hasta 1023 px (`phone` px, o la pantalla menos 56 si no entra), compu desde 1024
 * (`desktop` px, o media pantalla hasta 1279). Las dos versiones de la portada (la de compu está escondida en el celular,
 * pero su imagen se baja igual) y la pantalla de carga usan el mismo texto: el navegador elige un solo archivo.
 */
export const brandLogoSizes = (phone = 320, desktop = 540) =>
  `(min-width: 1280px) ${desktop}px, (min-width: 1024px) 50vw, (max-width: ${phone + 56}px) calc(100vw - 56px), ${phone}px`;
export const BRAND_LOGO_SIZES = brandLogoSizes();

export function BrandLogoSources({ sizes = BRAND_LOGO_SIZES }: { sizes?: string }) {
  return <>
    <source type="image/avif" srcSet={SET('avif')} sizes={sizes} />
    <source type="image/webp" srcSet={SET('webp')} sizes={sizes} />
  </>;
}
