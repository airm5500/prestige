package rest.service.impl.controle;

import java.util.ArrayList;
import java.util.List;
import rest.report.pdf.TableauPdf;
import rest.service.impl.EcartsInventaire;

/**
 * Retour du 12/12 (point 3) : edition de controle d'un bon de livraison (etat de controle des achats). Memes colonnes
 * et meme regle que la fenetre « Details » du bon : ecart = comptage - stock ; une section par BL quand plusieurs bons
 * sont imprimes, chaque section close par son total, puis un total general.
 *
 * <p>
 * Calcul pur (aucun acces a la base) : verifie par {@code EditionControleBlCoherenceTest}.
 */
public final class EditionControleBl {

    private EditionControleBl() {
    }

    /** Ligne d'un bon, telle que la fenetre « Details » l'affiche. */
    public static final class Ligne {
        public final String cip, designation, controlePar, controleLe;
        public final long prixAchat, prixVente;
        public final int stock, comptage;
        public final boolean controle;
        /** Demande 89 : explication de l'ecart (motif, confondu, commentaire, par, le) ; null sans explication. */
        private org.json.JSONObject explication;

        public Ligne(String cip, String designation, long prixAchat, long prixVente, int stock, int comptage,
                boolean controle, String controlePar, String controleLe) {
            this.cip = cip == null ? "" : cip;
            this.designation = designation == null ? "" : designation;
            this.prixAchat = prixAchat;
            this.prixVente = prixVente;
            this.stock = stock;
            this.comptage = comptage;
            this.controle = controle;
            this.controlePar = controlePar == null ? "" : controlePar;
            this.controleLe = controleLe == null ? "" : controleLe;
        }

        public Ligne expliquee(org.json.JSONObject e) {
            this.explication = e;
            return this;
        }

        public int ecart() {
            return comptage - stock;
        }
    }

    /** Bon de livraison : en-tete et lignes dans l'ordre du bon. */
    public static final class Bon {
        public final String reference, grossiste, date;
        public final List<Ligne> lignes = new ArrayList<>();

        public Bon(String reference, String grossiste, String date) {
            this.reference = reference == null ? "" : reference;
            this.grossiste = grossiste == null ? "" : grossiste;
            this.date = date == null ? "" : date;
        }
    }

    /** Totaux d'un bon ou de l'edition. */
    public static final class Totaux {
        public int lignes, controlees, stock, comptage, ecart;
        public long valeurEcartAchat;

        void ajouter(Ligne l) {
            lignes++;
            controlees += l.controle ? 1 : 0;
            stock += l.stock;
            comptage += l.comptage;
            ecart += l.ecart();
            valeurEcartAchat += l.prixAchat * l.ecart();
        }

        void ajouter(Totaux t) {
            lignes += t.lignes;
            controlees += t.controlees;
            stock += t.stock;
            comptage += t.comptage;
            ecart += t.ecart;
            valeurEcartAchat += t.valeurEcartAchat;
        }
    }

    public static final String[] ENTETES = { "CIP", "Désignation", "Prix achat", "Prix vente", "Stock", "Comptage",
            "Écart", "Contrôlé", "Contrôlé par", "Le" };
    private static final float[] LARGEURS = { 9f, 30f, 8f, 8f, 6f, 7f, 6f, 6f, 12f, 10f };
    private static final boolean[] DROITE = { false, false, true, true, true, true, true, false, false, false };

    public static Totaux totaux(Bon b) {
        Totaux t = new Totaux();
        for (Ligne l : b.lignes) {
            t.ajouter(l);
        }
        return t;
    }

    public static Totaux totalGeneral(List<Bon> bons) {
        Totaux t = new Totaux();
        for (Bon b : bons) {
            t.ajouter(totaux(b));
        }
        return t;
    }

    /** Titre de section d'un bon : reference, grossiste, date. */
    public static String titre(Bon b) {
        StringBuilder s = new StringBuilder("BL N° ").append(b.reference);
        if (!b.grossiste.isEmpty()) {
            s.append(" — ").append(b.grossiste);
        }
        if (!b.date.isEmpty()) {
            s.append(" — livré le ").append(b.date);
        }
        return s.toString();
    }

    /** Demande 89 : lignes expliquees du bon, dans l'ordre du bon ; null s'il n'y en a pas (edition inchangee). */
    static TableauPdf.Section remarques(Bon b) {
        TableauPdf.Section s = new TableauPdf.Section();
        s.lignes = new ArrayList<>();
        for (Ligne l : b.lignes) {
            if (l.explication != null) {
                s.lignes.add(new String[] { l.cip, l.designation, String.valueOf(l.ecart()),
                        l.explication.optString("motif"), l.explication.optString("confondu"),
                        l.explication.optString("commentaire"), l.explication.optString("par"),
                        l.explication.optString("le") });
            }
        }
        if (s.lignes.isEmpty()) {
            return null;
        }
        s.titre = "Remarques du pointage — BL N° " + b.reference;
        s.entetes = new String[] { "CIP", "Désignation", "Écart", "Motif", "Produit confondu", "Commentaire", "Par",
                "Le" };
        s.largeurs = new float[] { 8f, 20f, 5f, 15f, 18f, 24f, 11f, 9f };
        s.droite = new boolean[] { false, false, true, false, false, false, false, false };
        return s;
    }

    /**
     * Sections de l'edition : un tableau par bon (dans l'ordre demande), puis le total general s'il y a 2 bons et +.
     */
    public static List<TableauPdf.Section> sections(List<Bon> bons) {
        List<TableauPdf.Section> sections = new ArrayList<>();
        for (Bon b : bons) {
            TableauPdf.Section s = new TableauPdf.Section();
            s.titre = titre(b);
            s.entetes = ENTETES;
            s.largeurs = LARGEURS;
            s.droite = DROITE;
            s.lignes = new ArrayList<>();
            for (Ligne l : b.lignes) {
                s.lignes.add(new String[] { l.cip, l.designation, EcartsInventaire.nombre(l.prixAchat),
                        EcartsInventaire.nombre(l.prixVente), String.valueOf(l.stock), String.valueOf(l.comptage),
                        String.valueOf(l.ecart()), l.controle ? "Oui" : "Non", l.controlePar, l.controleLe });
            }
            Totaux t = totaux(b);
            s.lignes.add(new String[] { "",
                    "Total BL " + b.reference + " (" + t.lignes + " ligne" + (t.lignes > 1 ? "s" : "") + ", "
                            + t.controlees + " contrôlée" + (t.controlees > 1 ? "s" : "") + ")",
                    "", "", String.valueOf(t.stock), String.valueOf(t.comptage), String.valueOf(t.ecart), "",
                    "Écart × prix achat", EcartsInventaire.nombre(t.valeurEcartAchat) });
            sections.add(s);
            TableauPdf.Section remarques = remarques(b);
            if (remarques != null) {
                sections.add(remarques);
            }
        }
        if (bons.size() > 1) {
            Totaux g = totalGeneral(bons);
            TableauPdf.Section total = new TableauPdf.Section();
            total.titre = "Total général (" + bons.size() + " BL)";
            total.entetes = new String[] { "Lignes", "Contrôlées", "Stock", "Comptage", "Écart", "Écart × prix achat" };
            total.largeurs = new float[] { 10f, 10f, 10f, 10f, 10f, 14f };
            total.droite = new boolean[] { true, true, true, true, true, true };
            total.lignes = new ArrayList<>();
            total.lignes.add(new String[] { String.valueOf(g.lignes), String.valueOf(g.controlees),
                    String.valueOf(g.stock), String.valueOf(g.comptage), String.valueOf(g.ecart),
                    EcartsInventaire.nombre(g.valeurEcartAchat) });
            sections.add(total);
        }
        return sections;
    }
}
