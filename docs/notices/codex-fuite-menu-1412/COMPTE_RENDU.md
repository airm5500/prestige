# Fuite memoire du menu volant (14/12) : compte rendu

Origine : Firefox 32 bits plante par manque de memoire a Ferke (09:18 et 09:46, ecran de vente, rapports .extra :
content process, « out of memory », PC a 87-93 %).

Defaut confirme : Navigation.js, ecouteur `hide` du menu volant : menu cache, oublie, jamais detruit.
- Test : test-menu-volant-detruit-1412.js. Sur e2b0105df : FAIL (2,3,...,9 menus restes ; +98 composants, +1 092 noeuds
  en 4 ouvertures). Corrige (307eaf04c) : PASS trois fois (0 menu, +2 composants, +192 noeuds).
- Mesure 300 lectures (test-memoire-scans-vente-1412.js), parcours de caisse (10 lectures puis TERMINER LA VENTE,
  30 ventes) : tas +0,14 Mo / 100 lectures, composants 0, ecouteurs 0, noeuds +111 : PASS deux fois.

Codex (RETOUR_CODEX.md), reconfirme point par point :
1-3. Chemins de fermeture, ouverture d'ecran, destroy sur menu visible : confirme sans anomalie (relu Navigation.js
     163-172, 249-252, 290-295, 315-320). Rien a corriger.
4.   Fenetres de VenteCtr en closeAction 'hide' (tiers payant, ayant droit, reglement, clients, medecin) : suspect, non
     prouve par un test ; non corrige (a mesurer dans un prochain lot).
5.   Tests : faux succes possible si exception (menu volant) -> catch ajoute ; reponses non verifiees (300 lectures) ->
     statut HTTP et success controles. Tests rejoues apres ces changements : PASS.

Reste mineur : reouvrir l'ecran de vente par le menu garde ~100 noeuds detaches par ouverture (contre ~750 avant).
