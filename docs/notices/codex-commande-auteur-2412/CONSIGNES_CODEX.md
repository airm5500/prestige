# Relecture en lecture seule : une commande a toujours un utilisateur (24/12/2026)
Demande : « donne un script pour les corriger mais ne permet plus que cela se reproduise dans l'application ».
Une commande `t_order` sans `lg_USER_ID` est invisible (jointure stricte sur `t_user` dans `OrderServiceImpl`) mais ses produits
passent pour « déjà commandés ».
A relire : le dernier commit de la branche (`git show HEAD`), surtout `AuteurCommandeListener`, `TOrder`, `OrderServiceImpl`,
`PharmaMlServiceImpl`, `outils/officine/commandes-sans-utilisateur.sql` et le test `commande/test-commande-toujours-un-auteur-2412.js`.
Cherche : un chemin de création ou de modification qui laisse encore une commande sans utilisateur ; une création légitime
désormais refusée (tâche de fond, ancienne page, borne, mobile) ; un mauvais utilisateur attribué ; une transaction PharmaML
perdue ; dans le script, un classement DOUBLON à tort (commande réelle supprimée), une perte de données, une exécution
partielle, des collations ou versions MariaDB (10.x) incompatibles, un retour en arrière faux, les déclencheurs de
`t_order` / `t_order_detail`. Pour chaque point : fichier et ligne, gravité, introduit ou préexistant, preuve. En français. Ne modifie rien.

# Seconde relecture
Corrigé depuis : doublons jamais supprimés sans confirmation par numéro (@DOUBLONS / @A_GARDER) ; classement et écriture dans une
seule transaction avec verrou ; `recu` pris en compte ; lignes supprimées exclues de l'empreinte ; retour en arrière conditionnel et
transactionnel ; collations compatibles 10.x ; changement de prix par en-têtes (utilisateur résolu dès l'entrée) ; test limité à ses
commandes, prix relu en base, paramètre remis valeur et statut. Relis seulement ces corrections (`git diff HEAD~1 HEAD`) : dis pour
chacune si elle est juste et si elle introduit un défaut nouveau. Réponse courte, en français. Ne modifie rien.
