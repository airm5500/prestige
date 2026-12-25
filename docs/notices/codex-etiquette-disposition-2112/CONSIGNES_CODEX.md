# Contre-vérification : étiquette personnalisée ignorée après une entrée en stock (plan du 20/12, point 5)

Lecture seule : ne modifie aucun fichier, n'écris dans aucune base, ne lance ni build ni déploiement.
Branche PRES-/etiquette-disposition-2112, diff avec origin/integration/recette-2026-10-29 (`git diff
origin/integration/recette-2026-10-29...HEAD`).

Défaut signalé : « si à la fin d'une entrée en stock je personnalise mon étiquette (je retire le grossiste) et que
j'imprime, il garde le grossiste ». La personnalisation (Étiquettage Pro > Personnalisation) enregistre une disposition
globale par type de code et dimension (`t_etiquette_disposition`, clé `CODE128|38.0x21.2`). La route `/Etiquete`
(`src/main/java/rest/report/pdf/Etiquete.java` : bon de livraison, panier, ligne de la gestion des étiquettes) l'ignorait
pour le code-barres classique et dessinait l'ancien modèle (`LabelSheetPdf.drawLabel`, « grossiste - date »).

Correction : `RegleDisposition.route` (appelée par `Etiquete.ecrire`) renvoie la disposition enregistrée pour tous les types, comme
l'impression interne d'Étiquettage Pro (`etiquetagepro/MoteurEtiquettes.pdf`). Sans disposition enregistrée, rien ne
change (ancien dessin).

Fichiers : `src/main/java/rest/report/pdf/Etiquete.java`, `src/main/java/rest/report/pdf/RegleDisposition.java`, tests `src/test/java/rest/report/pdf/EtiquetteDispositionRouteTest.java`
et `src/test/e2e/retours/test-etiquette-disposition-route-2112.js`. À lire aussi : `LabelSheetPdf.java` (write,
disposition, drawLabel, LabelData.valeurs, grossiste2D), `RenduDisposition.java`, `etiquetagepro/disposition/*.java`,
`EtiquetteEditionService.java` (dispositionEnregistree, construire, completerGs1).

À vérifier :
1. Non-régression stricte sans disposition enregistrée : PDF identique pour les trois sources et tous les types.
2. QR, DataMatrix, QR+, DataMatrix+ : comportement inchangé (contrôle de lisibilité, completerGs1, dispositions).
3. Écarts entre le rendu par disposition et l'ancien dessin du code-barres pour un poste qui a une disposition
   CODE128 : mention libre (`ligneAvecMention`), abréviation du grossiste, date vide, prix, CIP lisible, taille et
   lisibilité du code-barres, séparateur « -- », grossiste habituel (`grossisteProduit`) des étiquettes du panier et de
   la ligne qui apparaîtrait alors qu'il n'apparaissait pas avant. Dis lesquels sont des défauts.
4. Disposition CODE128 illisible ou corrompue en base : que se passe-t-il sur la route (Étiquettage Pro la refuse avec
   `controlerLisible`, la route ne contrôle que QR+ / DataMatrix+) ?
5. Moteur ANCIEN (JSP) : non concerné, à confirmer.
6. Les tests sont-ils assez forts (cas qui passerait à tort, test e2e qui ne passe pas par le vrai chemin) ?
7. Toute autre régression.

Réponds par point : confirmé / suspecté / faux positif, avec le fichier et la ligne cités.
