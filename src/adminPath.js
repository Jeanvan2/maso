// Accès discret au tableau de bord administrateur.
// Le lien public ne référence jamais ce chemin : les visiteurs ne voient que le site public.
export const ADMIN_PATH = '/masoandro-admin-4k7p';

export function adminUrl(sub = '') {
  return sub ? `${ADMIN_PATH}/${sub}` : ADMIN_PATH;
}
