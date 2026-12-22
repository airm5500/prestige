# Contre-verification (lecture seule) : question du passage au comptant, prix de la fiche verifie, confirmation au clavier

Arbre D:/projet/p3/segments-2212, `git diff 9bd68af14..HEAD`. Ne modifie rien, ne lance rien, ne lis aucune configuration hors du
depot. Trois demandes : 1. vente assurance vers comptant : la question elargissait le bouton et recouvrait la ligne ; elle prend
maintenant la place des boutons avec « Non » (Segments.js) ; 2. taches : si le prix de la fiche a change depuis l'affichage, le
serveur ne fait rien (prixFicheVu, facultatif) ; 3. PrestigeConfirmation.icone (partage par ~150 ecrans) prend le focus quand le
bouton d'origine l'avait. Priorite absolue : aucune regression. Cherche : focus vole a un ecran qui utilise la souris ou une
douchette, confirmation involontaire, question restee ouverte apres un changement venu du code (setValue, lecture seule, nouvelle
vente), largeur figee fausse, DoDevis (meme greffon), appel de faite() par un ancien client, transaction, tests qui ne prouvent pas.
Pour chaque point : gravite, fichier:ligne, scenario precis, introduit ou preexistant. Verdict. En francais.
