# Reconfirmation des points de Codex (29/12)

| Point de Codex | Reconfirmation | Suite |
|---|---|---|
| Ancien circuit d'impression (`Preenregistrement.java:4387, 4397, 4481`) | Confirmé, préexistant : appelé par `VenteFinisCtr.js:484-491` pour les seules ventes antérieures à la date de mise à jour | Non corrigé |
| Part 0 et comptant exact 1 001 : net 1 000 à l'écran, 1 005 sur le ticket combiné | Confirmé par lecture, préexistant | Non corrigé, à décider |
| Simulation FNE posée avant le `try`, retrait non garanti | Confirmé (test) | Corrigé |
| Attendus unitaires calculés par les fonctions de l'application | Confirmé (test) | Corrigé : attendus indépendants |
| Lien de vente modifiée posé en SQL, pas de cas carnet dédié | Confirmé | Limite connue |
