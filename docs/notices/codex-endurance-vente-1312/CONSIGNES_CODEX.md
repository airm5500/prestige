# Contre-vérification (lecture seule) : endurance de la vente et compteurs de la sonde

Dépôt : `D:/projet/p3/endurance-vente-1312`, branche `PRES-/endurance-vente-1312`. Revue de `eecae3cb7..HEAD`
seulement (`git diff eecae3cb7 HEAD`). Ne rien modifier, ne lancer ni base, ni serveur, ni navigateur, ni test.

But : à sanwi, la vente est fluide le matin et ralentit dans la journée. On cherche une accumulation dans le navigateur.

Changements :
1. `src/main/webapp/general/resources/js/sonde-gels.js` : toutes les 10 min (premier relevé à 1 min), la sonde relève
   composants ExtJS, magasins, clés de `Ext.cache`, nœuds du DOM, mémoire (`performance.memory`, Ko), ventes validées
   depuis le chargement, minutes depuis le chargement (au plus 12 relevés par résumé) ; elle note le type de chargement
   (navigation, relance…) et un numéro de chargement par session (`sessionStorage`).
2. `src/main/java/rest/service/impl/serveur/SondeGelsJournal.java` : `nettoyer()` garde `compteurs` (au plus 12,
   entiers bornés à [0, 100 000 000]) et `chargement` (type connu ou vide, numéro, session neuve, heure).
3. Tests : `SondeGelsJournalTest` (3 000 résumés tirés, graine 1312), cas I de `test-sonde-integree-1212.js`
   (rapprochement page ↔ résumé ↔ ligne du serveur, relance de la page), nouveau `test-endurance-vente-1312.js`
   (500 ventes au clavier dans le même onglet, compteurs tous les 50 ventes, pentes plafonnées).

Questions :
- Sécurité : le journal ou le résumé peut-il recevoir du texte saisi, un nom, un mot de passe, un jeton, ou une valeur
  non bornée (chaîne longue, objet imbriqué, clé inattendue) ? `chargement.heure` et `ecran` sont-ils filtrés ?
- La sonde elle-même peut-elle créer une accumulation (minuteur jamais arrêté, tableau qui grossit, écouteur ajouté à
  chaque relevé) ou un coût visible (`getElementsByTagName('*')` toutes les 10 min) ?
- Le comptage des ventes (`noterOperation`, statut 200 de « validation ») peut-il compter double ou rater des ventes ?
- Le numéro de chargement est-il juste avec plusieurs onglets ou un onglet dupliqué (sessionStorage copié) ?
- Test d'endurance : les pentes sont-elles discriminantes (une fuite de 1 composant ou 1 écouteur par vente serait-elle
  vue ?), le nettoyage retire-t-il tout (ventes, stocks posés), le contrôle écran = base est-il juste ? Le constat
  « Entrée vers le net sans effet » (47 fois sur 500, jamais après un retrait de ligne) est-il un défaut de l'écran ou
  du test (attente insuffisante) ?
- Aucune régression du journal existant (lignes déjà écrites, champs anciens) ?

Pour chaque point : Confirmé / Écarté / Suspecté, gravité, introduit ou préexistant, fichier:ligne. Retour en français,
contenu de ta réponse finale.
