# Contre-vérification Codex : gels de l'écran de vente et sonde intégrée (12/12/2026)

Lecture seule. Ne modifie aucun fichier, ne te connecte à aucune base, ne lance ni Payara ni navigateur. Réponds en
français. Ta réponse finale est enregistrée dans `RETOUR_CODEX.md` de ce dossier.

Pour chaque point : dis s'il est **confirmé** (tu cites le code, ligne et scénario qui le prouvent), **suspecté** (à
prouver) ou **écarté**, et sa gravité (bloquant, important, mineur). Distingue un défaut **introduit** par cette branche
d'un défaut **préexistant**. Pas de remarque de style.

## Ce qui a changé

- **Branche** : `PRES-/gels-vente-1212`, partie de l'intégration `a893fafff`. Voir `git diff a893fafff HEAD`.
- **Analyse d'origine** : `docs/notices/ANALYSE_GELS_JOURNAUX_2026-12-12.md` n'est pas sur cette branche ; résumé :
  sondes de moaye et capitale du 11/12, ExtJS 4.2 sous Firefox.

### Point 1 : double Entrée sur la quantité

- `VenteCtr.js`, `onQtySpecialKey` et nouveau `produitVideIntact` : si le champ produit est intact et vide (le premier
  ajout l'a déjà vidé), l'Entrée est ignorée et le curseur rendu au produit, sans `recoverVenteView` (qui reconstruisait
  tout l'écran). La reconstruction reste pour un champ produit réellement détruit.

### Point 2 : vente assurance en une seule mise en page

- `showAssureContainer`, `hideAssureContainer`, `onTypeVenteSelect`, `loadClientAssurance`, `choisirClientAssurance`,
  `onSelectClientAssurance` deviennent des enveloppes `enUneMiseEnPage(xxxCore, arguments)` ; le corps d'origine est
  inchangé dans `xxxCore`.
- `enUneMiseEnPage` : compteur `_miseEnPageGroupee`, `Ext.suspendLayouts`, `try`/`finally` avec `resumeLayouts(true)` ;
  à la sortie du plus externe, `fitGridToPanel` si `setGridFillHeight(true)` l'a demandé (différé si un appelant tient
  encore les mises en page).
- `loadVenteData` : le succès appelle `enUneMiseEnPage(appliquerVenteRelue, [response])` ; `appliquerVenteRelue` est
  l'ancien corps du rappel.

### Point 3 : animations

- `header.css`, `vente-theme.css`, `Header.js`, `PointageBons.js` : plus d'animation sans fin ; transform et opacité
  seulement ; trois répétitions puis un signal fixe ; vague des lettres et cloche rejouées toutes les 30 s par
  `prestigeHeaderRejouer` (rien si la page est cachée) ; `prefers-reduced-motion` respecté.

### Point 4 : montant reçu

- `montantRecuFrappe` (première frappe traitée tout de suite, frappes à moins de 60 ms regroupées et traitées à la fin
  de la rafale), `montantRecuSansAttente` (vidange : Entrée, sortie du champ, clôture), `montantRecuTraiter` (calcul
  sauté si la clé — vente, valeur brute, net, type de règlement, mode extra, montants et confirmations — n'a pas changé),
  `poserSiChange`, `activerCloture`. Les écouteurs `input` / `keyup` / `paste` / `change` passent tous par
  `montantRecuFrappe`.

### Point 5 : sonde intégrée

- `src/main/webapp/general/resources/js/sonde-gels.js` :
  - écart du minuteur ignoré si la page est ou a été cachée (`touchePeriodeCachee`) ; même règle pour le délai des
    touches et les opérations ;
  - gels des 30 premières secondes marqués `demarrage` et comptés à part (`cumul.gelsDemarrage`) ;
  - pas d'envoi périodique depuis une page cachée ; le résumé du moment où elle se cache part encore ;
  - un relevé local par onglet (`prestige.sondeGels.touches.<onglet>`, identifiant dans `sessionStorage`), onglet
    dupliqué détecté par `BroadcastChannel`, relevés de plus de 14 jours supprimés, ancien relevé commun repris ;
  - chronométrage : `Ext.layout.Context.prototype.run` et `fireFn` des écouteurs du bus de `control()` (la fonction
    d'origine `l.fn` n'est pas remplacée) ; `parFonction` et `ouLeTemps` envoyés ;
  - en-tête `X-Poste` (nom « Ce poste ») sur l'envoi ; à la fermeture, `fetch` keepalive avec cet en-tête (corps de
    moins de 60 000 caractères), sinon `sendBeacon`.
- `SondeGelsRessource.java` : `poste` = `ContexteRequete.poste(servletRequest)` (X-Poste, sinon nom réseau) ; `serveur`
  = l'ancien identifiant.
- `SondeGelsJournal.java` : liste blanche étendue (`onglet`, `moment`, `ouLeTemps`, `parFonction`), motifs stricts.

## À vérifier

1. **Régressions fonctionnelles de la vente** (point 1, 2, 4) :
   - Point 1 : un cas où l'Entrée sur la quantité avec produit vide devait réellement reconstruire l'écran (combo
     détruit, liste détruite, vue remplacée) et ne le fait plus ?
   - Point 2 : dans les `xxxCore`, une lecture de taille / position / visibilité DOM, un `focus` immédiat ou un rappel
     asynchrone qui dépend d'une mise en page faite pendant la suspension ? Une exception laisse-t-elle
     `_miseEnPageGroupee` ou la suspension déséquilibrée ? Imbrication avec `resetAll` (qui suspend aussi) ?
   - Point 4 : une frappe perdue, une monnaie fausse, une clôture lancée avant la fin de la rafale avec un montant
     ancien, un contrôle de sécurité (`_blockedSecurityValue`, `_confirmedMaxDigitsValue`, `_changeConfirmedForValue`)
     contourné parce que le calcul est sauté ? Une vente suivante qui hérite de la clé de la précédente ?
2. **Animations** : un signal métier qui ne se voit plus (champ actif, bouton prêt, type de vente actif, cloche,
   avoir) ; le minuteur de 30 s de l'en-tête doublé à chaque rechargement de l'en-tête ?
3. **Sonde** :
   - un vrai gel ignoré à tort (page visible) ou un faux gel encore compté ;
   - une donnée saisie (touche, texte, mot de passe, nom de patient) qui pourrait arriver au serveur ou dans le
     fichier, notamment par `parFonction`, `ouLeTemps`, `onglet` ou l'en-tête `X-Poste` ;
   - l'enrobage des `fireFn` : un écouteur qui ne peut plus être retiré, une valeur de retour (`false`) perdue, un
     écouteur `single` / `buffer` / `delay` cassé, un coût par appel trop élevé ;
   - le `fetch` keepalive à la fermeture : envoi en double avec `sendBeacon`, ou perdu ;
   - le détecteur d'onglet dupliqué : deux onglets qui se volent mutuellement l'identifiant.
4. **Tests** : chaque test d'écran de `src/test/e2e/gels-vente/` passe-t-il bien par les gestes de l'utilisateur ?
   Un contrôle qui passerait sur l'ancien code par construction ? Un nettoyage qui retirerait autre chose que les
   données du test ?
