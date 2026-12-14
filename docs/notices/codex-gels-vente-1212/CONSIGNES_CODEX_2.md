# Contre-vérification Codex, seconde passe : corrections faites après ton premier retour (12/12/2026)

Lecture seule. Ne modifie aucun fichier, ne te connecte à aucune base, ne lance ni Payara ni navigateur. Réponds en
français. Ton premier retour est dans `RETOUR_CODEX.md` de ce dossier.

Voir `git diff 380e35340 HEAD` sur la branche `PRES-/gels-vente-1212`. Corrections, chacune prouvée d'abord par un test
d'écran rouge sur le WAR `380e35340` :

1. `VenteCtr.produitVideIntact` : liste déroulante détruite (`produitCmp.picker` détruit) : la reconstruction reste due
   (test `test-double-entree-quantite-1212.js`, cas C2).
2. `VenteCtr.montantRecuFrappe` : un champ vide est toujours traité tout de suite (effacement puis collage de la même
   valeur après une alerte annulée : l'alerte est reposée comme sur l'intégration ; test
   `test-montant-recu-rafale-1212.js`, cas E). `extraModeManualAmount` entre dans la clé du calcul.
3. `sonde-gels.js` : écart ignoré seulement si la page est cachée ou est redevenue visible après le début de l'écart
   (`visibleDepuis > debut`, plus de marge de 100 ms ; test `test-sonde-integree-1212.js`, cas E2) ; moment du gel
   daté à son début ; `sendBeacon` en secours d'un `fetch` keepalive refusé ; détecteur d'onglet dupliqué : seul le plus
   ancien (`ne`, heure d'installation) répond « déjà pris ».
4. Tests : nettoyage du test de la sonde borné à ses onglets et à son nom de poste ; pire appel unitaire des mises en
   page dans le test assurance.

À vérifier : chaque correction est-elle juste et sans nouvelle régression ? En particulier :
- 2 : un champ vide traité tout de suite peut-il casser le regroupement d'une rafale de douchette (sélection puis
  frappe : la valeur passe-t-elle par vide ?) ou l'ordre des traitements avec un traitement en attente ?
- 3 : `visibleDepuis` vaut `Infinity` tant que la page est cachée : un écart, une touche ou une opération commencés
  page visible et finis après un passage caché sont-ils bien ignorés ? Un vrai gel est-il encore masqué ?
- 3 : le détecteur d'onglet : un onglet rechargé (F5, même `sessionStorage`) se fait-il voler son identifiant par
  sa propre instance précédente qui se décharge ?
Pour chaque point : confirmé / suspecté / écarté, gravité, introduit ou préexistant, avec ligne et scénario.
