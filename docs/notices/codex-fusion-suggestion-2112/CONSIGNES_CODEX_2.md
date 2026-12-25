# Contre-vérification n° 2 : fusion de suggestions, cible modifiable et garde-fou (lecture seule)

Ne rien modifier. Ne rien écrire en base. Ne pas ouvrir `D:\CONF\LABOREX\CONF`.
Branche `PRES-/fusion-suggestion-statut-2112`. Partie à relire : `git diff b89d6e8e5..23150e03a` (le reste a déjà
été relu, voir `codex.log` dans ce dossier).

## Décision de l'utilisateur du 21/12 (remplace « cible verrouillée »)

- Fusion de suggestions clôturées : cible « CLÔTURÉE » + bulle (i), modifiable librement (saisie, quantités, ajout et
  retrait de lignes) comme une suggestion normale ; elle reste clôturée.
- Fusion de suggestions commandées (CSV, PharmaML, MANUEL) : cible « CLÔTURÉE » + bulle (i) ; modification permise ;
  dès la première modification elle repasse « MANUELLE » ; la bulle (i) est conservée (modification et réouverture).
- Garde-fou : commander (Générer CSV, PharmaML, « marquer commandée ») une cible qui contient des lignes issues de
  suggestions commandées se fait DANS le bouton, sans fenêtre : premier clic, le bouton affiche « Contient des lignes
  déjà commandées le … (CSV) — cliquer encore pour commander » ; second clic, la commande.
- Le refus de saisie de `ws_transaction.jsp` ne bloque plus ces cibles (il reste pour une source `fusionnee`).

## Ce qui a changé

- `V8.9.4__fusion_suggestion_provenance.sql` : colonne `t_suggestion_order.str_DEJA_COMMANDEE` (date jj/mm/aaaa et mode
  de chaque commande d'origine, séparés par \u001f, entrées par \u001e). La migration n'est encore appliquée sur aucune
  base de production.
- `FusionSuggestions` : `ajouterDejaCommandee`, `reunirDejaCommandee`, `gardeFou`, `libelleMode`.
- `SuggestionImpl` : `refusVerrou` ne vise plus que `fusionnee` ; `marquerModifiee` (statique, requête native) et
  `marquerModifiee(TSuggestionOrder)` appelés par `refuserSiVerrouillee` (ajout, quantités, prix, suppression de ligne),
  par les retraits / ramener (avant `merge(order)`), par le nettoyage si des lignes sont retirées ; fusion : relève de
  `str_DEJA_COMMANDEE` (héritage) et de `dt_COMMANDEE` / `str_MODE_COMMANDE` de chaque source commandée, écrit sur la
  cible ; liste : `str_GARDE_FOU` ; `gardeFou(id)`.
- `SuggestionRessource` : `GET v1/suggestion/{id}/garde-fou`.
- `ws_transaction.jsp` : `marquerModifiee` après `onEdit`, `create`, `update`, dans sa propre transaction.
- `Suggestion_Manager.js` : `gardeFouLigne` (confirmation dans l'icône, `PrestigeConfirmation.icone`) pour l'icône CSV,
  PharmaML, « Marquer commandée », « Cloner » ; bouton du bas « Commander par PharmaML » (`PrestigeConfirmation.bouton`).
- `SuggerercdeManager.js` : garde-fou lu à l'ouverture (`gardeFouLu`) et au clic (`lireGardeFou`) ; « Exporter CSV » et
  « Commander par PharmaML » armés avec le texte du garde-fou ; question de fin de saisie complétée.
- Tests : `FusionSuggestionsCoherenceTest` (garde-fou, 5 000 cas, graine 21122026), test d'écran
  `plan2012/test-fusion-suggestion-statut-2112.js` réécrit pour la nouvelle règle.

## À vérifier (citer fichier et ligne)

1. **Aucune régression** pour une suggestion qui n'est pas issue d'une fusion : `str_GARDE_FOU` vide, comportement des
   icônes et boutons inchangé (même confirmation, même nombre de clics), `onbtnexportcsv` (la lecture du garde-fou
   peut-elle retarder ou perdre le premier clic, ou faire exiger un troisième clic ?), question de fin de saisie.
2. **Passage à MANUELLE** : toutes les routes de modification sont-elles couvertes (REST, JSP, retraits, ramener,
   nettoyage à l'ouverture, `updateItemSeuil`, changement de grossiste, éclatement, fusion ancienne `merge-suggestion`) ?
   Une modification refusée (montant hors bornes, `SaisieSuggestionRefusee`) laisse-t-elle quand même le statut changé ?
   L'entité chargée en mémoire peut-elle réécrire `cloturee` par-dessus la requête native ?
3. **Garde-fou** : couvre-t-il toutes les façons de commander depuis l'écran (icônes, boutons, fin de saisie,
   transformation en commande, clonage, PharmaML en arrière-plan) ? Héritage quand une cible est refusionnée (nouvelle
   fusion par FUSIONNER ; ancienne fusion `merge-suggestion` ; éclatement) ; date manquante (ancien statut `enable`).
4. **Données** : `str_DEJA_COMMANDEE` écrite et relue (liste, garde-fou, saisie, test) ; longueur 1000 suffisante ;
   la purge des suggestions, la suppression d'une cible.
5. **Tests** : le test d'écran prouve-t-il vraiment « aucune commande au premier clic » et « commande au second » ? Un
   contrôle passerait-il à tort ?

Pour chaque point : constat, défaut introduit ou préexistant, gravité (bloquant / à corriger / mineur), et comment le
prouver par un essai (test qui échoue). Écris ta réponse complète en sortie. En français.
