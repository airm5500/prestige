package rest.service.impl;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import rest.report.pdf.TableauPdf;

/**
 * Retour du 13/12 : commentaire facultatif par ligne d'inventaire (correction a faire). Texte ramene a une ligne
 * (retours a la ligne et caracteres de controle remplaces par une espace, espaces repetees reduites), 255 caracteres au
 * plus, vide = aucun commentaire. Edition des lignes commentees : un tableau par emplacement (ordre de l'ecran), CIP,
 * designation, stock machine (avec le droit et la case « Afficher stock »), quantite comptee (« non compté » sinon),
 * ecart (compte - machine, vide si non compte), commentaire ; puis le nombre de lignes commentees.
 *
 * <p>
 * Classe sans base ; regles verifiees par CommentairesInventaireCoherenceTest.
 */
public final class CommentairesInventaire {

    /** Longueur de la colonne t_inventaire_famille.str_COMMENTAIRE. */
    public static final int LONGUEUR_MAX = 255;

    private CommentairesInventaire() {
    }

    /**
     * Commentaire tel qu'il est enregistre ; null s'il ne reste rien.
     * <p>
     * Demande 85 (15/12) : les caracteres hors du plan de base (emojis, 4 octets en UTF-8) et les demi-paires isolees
     * sont retires. La colonne et les connexions a MariaDB sont en utf8 sur 3 octets : un seul emoji faisait echouer
     * l'enregistrement (erreur 500, « Incorrect string value » au journal avec les premiers octets du texte). Meme
     * regle que les anomalies du support (AnomalieRegles.texte).
     */
    public static String normaliser(String texte) {
        String t = nettoyer(texte);
        if (t != null && t.codePointCount(0, t.length()) > LONGUEUR_MAX) {
            t = t.substring(0, t.offsetByCodePoints(0, LONGUEUR_MAX)).trim();
        }
        return t;
    }

    /** Meme nettoyage, sans limite de longueur (demande 89 : un commentaire trop long y est refuse, pas tronque). */
    static String nettoyer(String texte) {
        if (texte == null) {
            return null;
        }
        /*
         * seconde contre-verification Codex : les liants invisibles des emojis composes (U+200D, selecteurs U+FE00 a
         * U+FE0F, U+20E3) et les autres caracteres de format invisibles (\p{Cf}) sont retires aussi, sinon un emoji
         * famille laissait un commentaire invisible a la place de l'existant
         */
        String t = texte.replaceAll("[\\p{Cf}\\uFE00-\\uFE0F\\u20E3]", "").replaceAll("[^\\u0000-\\uFFFF]|\\p{Cs}", " ")
                .replaceAll("[\\p{Cntrl}\\u2028\\u2029]", " ").replaceAll("\\s+", " ").trim();
        return t.isEmpty() ? null : t;
    }

    /**
     * Demande 85 : vrai si le texte avait un contenu, mais rien que des caracteres retires (emojis seuls) ; l'envoi est
     * alors refuse plutot que de retirer le commentaire existant.
     */
    public static boolean seulementCaracteresRetires(String texte) {
        return texte != null && normaliser(texte) == null
                && !texte.replaceAll("[\\p{Cntrl}\\u2028\\u2029\\s]", "").isEmpty();
    }

    /** Une ligne commentee, telle que lue en base. */
    public static final class Ligne {
        public final String groupe, cip, designation, commentaire;
        public final int machine, compte;
        public final boolean comptee;

        public Ligne(String groupe, String cip, String designation, int machine, int compte, boolean comptee,
                String commentaire) {
            this.groupe = groupe == null || groupe.trim().isEmpty() ? "Sans emplacement" : groupe.trim();
            this.cip = cip == null ? "" : cip;
            this.designation = designation == null ? "" : designation;
            this.machine = machine;
            this.compte = compte;
            this.comptee = comptee;
            this.commentaire = commentaire == null ? "" : commentaire;
        }

        public int ecart() {
            return compte - machine;
        }
    }

    public static String[] entetes(boolean stock) {
        List<String> e = new ArrayList<>(List.of("CIP", "Désignation"));
        if (stock) {
            e.add("Stock machine");
        }
        e.add("Quantité comptée");
        e.add("Écart");
        e.add("Commentaire");
        return e.toArray(new String[0]);
    }

    static String[] valeurs(Ligne l, boolean stock) {
        List<String> v = new ArrayList<>(List.of(l.cip, l.designation));
        if (stock) {
            v.add(String.valueOf(l.machine));
        }
        v.add(l.comptee ? String.valueOf(l.compte) : "non compté");
        v.add(l.comptee ? String.valueOf(l.ecart()) : "");
        v.add(l.commentaire);
        return v.toArray(new String[0]);
    }

    private static float[] largeurs(boolean stock) {
        return stock ? new float[] { 8f, 26f, 7f, 8f, 6f, 45f } : new float[] { 8f, 28f, 8f, 6f, 50f };
    }

    private static boolean[] droite(boolean stock) {
        int n = entetes(stock).length;
        boolean[] d = new boolean[n];
        for (int i = 2; i < n - 1; i++) {
            d[i] = true;
        }
        return d;
    }

    /**
     * Sections : un tableau par suite de lignes du meme groupe, dans l'ordre exact des lignes recues (celui de l'ecran
     * ; contre-verification du 13/12 : regrouper par libelle deplacait les lignes d'un groupe revenu plus loin), puis
     * le nombre de lignes.
     */
    public static List<TableauPdf.Section> sections(List<Ligne> lignes, boolean stock) {
        List<Map.Entry<String, List<Ligne>>> groupes = new ArrayList<>();
        for (Ligne l : lignes) {
            if (groupes.isEmpty() || !groupes.get(groupes.size() - 1).getKey().equals(l.groupe)) {
                groupes.add(new java.util.AbstractMap.SimpleEntry<>(l.groupe, new ArrayList<>()));
            }
            groupes.get(groupes.size() - 1).getValue().add(l);
        }
        List<TableauPdf.Section> sections = new ArrayList<>();
        for (Map.Entry<String, List<Ligne>> g : groupes) {
            TableauPdf.Section s = new TableauPdf.Section();
            s.titre = g.getKey() + " (" + g.getValue().size() + " ligne" + (g.getValue().size() > 1 ? "s" : "") + ")";
            s.entetes = entetes(stock);
            s.largeurs = largeurs(stock);
            s.droite = droite(stock);
            s.lignes = new ArrayList<>();
            for (Ligne l : g.getValue()) {
                s.lignes.add(valeurs(l, stock));
            }
            sections.add(s);
        }
        TableauPdf.Section total = new TableauPdf.Section();
        total.titre = "Total";
        total.entetes = new String[] { "Lignes commentées" };
        total.largeurs = new float[] { 20f };
        total.droite = new boolean[] { true };
        total.lignes = new ArrayList<>();
        total.lignes.add(new String[] { String.valueOf(lignes.size()) });
        sections.add(total);
        return sections;
    }

    public static String sousTitre(String inventaire, String emplacement, boolean stock) {
        return (inventaire == null ? "" : inventaire) + " · "
                + (emplacement == null || emplacement.trim().isEmpty() ? "Tous les emplacements" : emplacement.trim())
                + (stock ? " · avec le stock machine" : "");
    }
}
