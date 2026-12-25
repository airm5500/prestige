# Seconde contre-vérification : écran de vente vide

Lecture seule. Branche PRES-/vente-mise-en-page-bloquee-1912 : diff 8ce91be3a..41469d89a (retouches après ta première
relecture, `codex.log`), et `RECONFIRMATION.md` (ma reconfirmation point par point).

À vérifier :
1. `VenteCtr.appliquerVenteRelue` : resetTitle(lgTYPEVENTEID) pour tous les types. Effets de bord : prévente, devis,
   ventes en dépôt, reprise d'une vente différée, vente rappelée par le scan, ordre avec updateComboxFields et
   loadClientAssurance ; showAssureContainerCore revenu à l'origine : le titre est-il encore juste dans chaque chemin ?
2. Filet de `app.js` : try/catch par reprise, ERROR avec pile, compteur final, arrêt après 10 échecs. Nouveaux défauts ?
   Le filet arrêté définitivement après 10 échecs est-il le bon choix ?
3. Test : interception des signalements (support/events, anomalies) et nettoyage ciblé ; suspension posée à
   l'arrivée des données de la vente (cas 3) ; erreur simulée dans flushLayouts (cas 4) ; rapprochements.
4. Ma reconfirmation : désaccords ?

Réponds par point : confirmé / suspecté / faux positif, avec la ligne citée.
