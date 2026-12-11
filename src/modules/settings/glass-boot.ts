// Sem dependências: importado pelo layout (Server Component) e por glass-settings.

export const GLASS_STORAGE_KEY = "codit:glass-prefs:v1";

/** Script inline do `<head>`: religa o vidro antes do primeiro paint (padrão: ligado). */
export const GLASS_BOOT_SCRIPT = `(function(){var r=document.documentElement;try{var g=JSON.parse(localStorage.getItem(${JSON.stringify(
  GLASS_STORAGE_KEY,
)})||"null");if(g&&g.enabled===false)return}catch(e){}r.setAttribute("data-glass","on")})();`;
