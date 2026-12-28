**Application**

- **Faible — `VenteCtr.js:4755`** — Sur un navigateur sans support natif de `placeholder`, passer d’un à deux opérateurs peut laisser « 4 derniers » comme valeur réelle. Le nettoyage produit alors `IERS`, accepté comme code.
- **Faible — `VenteVNO.js:1467`** — Un opérateur configuré avec un nom long, par exemple « ORANGE MONEY », sera tronqué à 88 px, même en paiement simple.

**Tests**

- **Moyenne — `test-place-paiement-mobile-2812.js:37,49`** — L’assertion annonce « sans défilement », mais accepte désormais un défilement aussi important qu’en espèces. À 600 px, elle accepte également un bouton Terminer hors écran en paiement mobile.
- **Faible — `test-place-paiement-mobile-2812.js:53`** — Au retour aux espèces, la grille peut rester aussi réduite qu’avec deux opérateurs. Le test ne prouve plus la récupération de l’espace initial.

Aucune autre régression établie concernant la saisie, les champs détruits, les performances ou le message sous-seuil. Relecture statique uniquement, sans exécution des tests ni modification du dépôt.