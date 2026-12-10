// Sem dependências: importado pelo layout (Server Component) e pelo appearance-service.

/**
 * Cópia do que foi aplicado no `<html>`, lida pelo script de boot do layout
 * antes da primeira pintura: sem ela, o HTML estático mostra o tema padrão até
 * o React hidratar (o "pisca" ao recarregar).
 */
export const APPEARANCE_BOOT_STORAGE_KEY = "codit:appearance:boot";

/** Script inline do `<head>`: reaplica o snapshot antes do primeiro paint. */
export const APPEARANCE_BOOT_SCRIPT = `(function(){try{var s=JSON.parse(localStorage.getItem(${JSON.stringify(
  APPEARANCE_BOOT_STORAGE_KEY,
)})||"null");if(!s||typeof s!=="object")return;var r=document.documentElement,k;for(k in s.a){if(k.indexOf("data-")===0&&typeof s.a[k]==="string")r.setAttribute(k,s.a[k])}for(k in s.v){if(k.indexOf("--user-accent-")===0&&typeof s.v[k]==="string")r.style.setProperty(k,s.v[k])}}catch(e){}})();`;
