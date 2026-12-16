# Contre-verification : quantite vide dans la suggestion de commande (lecture seule)

Depot : D:/projet/p3/qte-vide-1612, commit fe5496516 (`git show fe5496516`). Ne rien modifier, ne lancer aucun test,
aucune ecriture en base, ne pas ouvrir D:\CONF. Lecture du code uniquement.

Constat (officine plaque, 15/12 13:11) : dans la saisie d'une suggestion de commande, quantite effacee puis Entree :
l'ecran envoie qte = null a POST api/v1/suggestion/item/update-qte-cmde, le serveur repond 500
(Objects.requireNonNull dans SuggestionImpl.updateItemQteCmde) et une fenetre « Erreur » s'ouvre. Le test e2e a aussi
montre qu'une quantite negative etait acceptee et ecrite (int_NUMBER -2, int_PRICE -300).

Correctif :
- SuggerercdeManager.js (editeur de la colonne QTE, specialkey Entree) : quantite vide, non numerique ou negative :
  rien n'est envoye, l'editeur est rouvert sur la meme ligne avec le message dans le champ ; blankText et minText ;
- SuggestionRessource.updateItemQteCmde : 400 avec message si qte absente ou negative ;
- SuggestionImpl : refusQuantiteCommande, montantAchatLigne (prix d'achat absent = 0), utilises par updateItemQteCmde.
Tests : src/test/e2e/reappro/test-suggestion-quantite-vide-1612.js (37/37, echouait 15/37 avant),
src/test/java/rest/service/impl/QuantiteSuggestionCommandeCoherenceTest.java.

A verifier :
1. L'ecran : le chemin Entree sur champ vide/negatif est-il le seul par lequel une quantite invalide part ? Autres
   chemins (Tab, clic ailleurs, completeEdit, evenement 'edit' qui ignore int_NUMBER, saisie rapide, ajout de produit
   par int_QUANTITE l.~952) ? Le Ext.defer + startEdit peut-il rouvrir la mauvaise ligne (grille rechargee, page
   changee, ligne supprimee entre-temps) ou boucler ?
2. Le serveur : d'autres appelants de updateItemQteCmde (PrevisionCommandeServiceImpl l.~1341) changent-ils de
   comportement ? IllegalArgumentException dans un EJB : effet sur la transaction et la reponse ? Le passage du prix
   d'achat absent de NPE a 0 est-il sans risque ?
3. Les autres routes voisines (update-seuil, update-prixachat, update-prixvente, item/add) ont-elles le meme defaut
   (null -> 500, negatif ecrit) ? Les citer, sans les corriger.
4. Les tests : prouvent-ils le defaut (echec sur l'ancien code) et le correctif ? Rapprochement grille / base /
   montants affiches correct ? Nettoyage limite aux lignes E2E-SQV- ? Le test de coherence verifie-t-il de vraies
   regles ?

Pour chaque point : fichier et ligne, defaut prouve ou suppose, gravite, et le test qui le montrerait.
Ecrire la reponse dans docs/notices/codex-qte-vide-1612/RETOUR_CODEX.md n'est pas possible en lecture seule :
repondre sur la sortie standard. Reponse en francais.
