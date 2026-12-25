# Contre-vérification : résumé d'Impression Prestige effacé par celui du panier (plaque, 21/12)

Lecture seule : ne modifie aucun fichier, n'écris dans aucune base, ne lance ni build ni déploiement.
Branche PRES-/etiquette-disposition-2112, commit de la correction : le dernier qui touche
`src/main/webapp/general/app/view/stockmanagement/etiquetagepro/ImpressionPrestige.js` (`git log -1 -p -- <fichier>`).

Constat (domain7, base plaque, prouvé par `src/test/e2e/retours/test-etiquette-disposition-route-2112.js`, contrôle
« résumé du bon affiché (2 étiquettes) ») : après une entrée en stock, Impression Prestige s'ouvre sur le bon choisi
mais affiche « 0 étiquette », « Générer le PDF » grisé. Réponses `impression/resume` reçues dans l'ordre :
BL=2, BL=2, PANIER=0. À l'ouverture (`ouvrir`), les `setValue` de `#impCode` et `#impParProduit` déclenchent
`resume()` avec la source par défaut (PANIER) avant `appliquerPreset` ; sur plaque (98 000 lignes t_etiquette) le
résumé du panier répond en dernier et remplace celui du bon. Même défaut avec l'ancien WAR a6897d742.

Correction : chaque appel de `resume()` reçoit un numéro ; une réponse n'est affichée que si elle est la plus récente
et si sa source est celle affichée.

À vérifier :
1. La correction couvre-t-elle tous les chemins (ouverture sans préréglage, préréglage PANIER / LIGNE / BL, changement
   de source, de bon, de code, de « selon le type », après « Générer le PDF » qui rappelle `resume`) ? Un résumé
   pourrait-il ne plus jamais s'afficher (écran bloqué sur l'ancien état) ?
2. Le cas « BL sans bon choisi » (sortie anticipée) invalide-t-il correctement une réponse en cours ?
3. Autres appels concurrents du même écran (`impression/bons` dans `appliquerPreset` et `majSource`) : même défaut ?
4. Le test d'écran prouve-t-il le défaut (attente de la bonne réponse, pas d'un délai fixe) ?
5. Toute régression.

Réponds par point : confirmé / suspecté / faux positif, avec le fichier et la ligne cités.
