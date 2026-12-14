package rest.service.impl;

/**
 * Cahier des charges du 13/12 : MAJ rapide de la reserve et reserve comptee saisies depuis la ligne d'inventaire, sans
 * base ni transaction pour etre verifiees seules (MajReserveInventaireCoherenceTest).
 *
 * <p>
 * Saisie : rien ne bouge en stock. La ligne garde la quantite a transferer (positive vers le rayon), son stock de
 * depart devient le rayon apres MAJ et la quantite comptee aussi (une seule action). La MAJ suit exactement le calcul
 * du menu MAJ rapides ({@link MajRapideReserve}) : rayon OU reserve saisi, l'autre deduit, total machine inchange. La
 * reserve comptee, facultative, est la reserve reellement trouvee : ecart reserve = reserve comptee - reserve deduite.
 * </p>
 *
 * <p>
 * Cloture, dans cet ordre : la MAJ (transfert, total inchange), l'ecart de reserve (la reserve prend la reserve
 * comptee), puis l'inventaire du rayon comme avant (quantite comptee si elle differe du stock de depart).
 * </p>
 */
public final class MajReserveInventaire {

    private MajReserveInventaire() {
    }

    /** Resultat d'une saisie : un refus, ou les valeurs a garder sur la ligne. */
    public static final class Saisie {
        public final String refus;
        /** quantite transferee, positive de la reserve vers le rayon, negative vers la reserve, 0 sans MAJ */
        public final int quantite;
        public final int rayonApres;
        public final int reserveDeduite;
        public final Integer reserveComptee;
        public final Integer ecartReserve;

        private Saisie(String refus, int quantite, int rayonApres, int reserveDeduite, Integer reserveComptee) {
            this.refus = refus;
            this.quantite = quantite;
            this.rayonApres = rayonApres;
            this.reserveDeduite = reserveDeduite;
            this.reserveComptee = reserveComptee;
            this.ecartReserve = refus == null && reserveComptee != null ? reserveComptee - reserveDeduite : null;
        }

        static Saisie refus(String motif) {
            return new Saisie(motif, 0, 0, 0, null);
        }
    }

    /**
     * @param baseRayon
     *            stock de depart de la ligne hors MAJ (rayon machine a la creation ou a l'actualisation)
     * @param reserveMachine
     *            reserve en base au moment de la saisie
     * @param rayonCible
     *            nouveau stock rayon saisi, ou null
     * @param reserveCible
     *            nouvelle reserve saisie, ou null (ignoree si le rayon est saisi)
     * @param reserveComptee
     *            reserve reellement trouvee, ou null
     */
    public static Saisie saisir(int baseRayon, int reserveMachine, Integer rayonCible, Integer reserveCible,
            Integer reserveComptee) {
        if (reserveComptee != null && reserveComptee < 0) {
            return Saisie.refus("La réserve comptée ne peut pas être négative.");
        }
        Integer reserveSaisie = rayonCible != null ? null : reserveCible;
        if (rayonCible == null && reserveSaisie == null) {
            if (reserveComptee == null) {
                return Saisie.refus("Saisissez le nouveau stock rayon, la nouvelle réserve ou la réserve comptée.");
            }
            return new Saisie(null, 0, baseRayon, reserveMachine, reserveComptee);
        }
        int total = baseRayon + reserveMachine;
        if (rayonCible != null && rayonCible.intValue() == baseRayon
                || reserveSaisie != null && reserveSaisie.intValue() == reserveMachine) {
            /* repartition inchangee : pas de transfert, seule la reserve comptee compte */
            return new Saisie(null, 0, baseRayon, reserveMachine, reserveComptee);
        }
        if (baseRayon < 0 || reserveMachine < 0) {
            return Saisie.refus("Stock négatif en base (rayon " + baseRayon + ", réserve " + reserveMachine
                    + ") : la MAJ rapide n'est pas possible sur ce produit.");
        }
        MajRapideReserve.Resultat m = MajRapideReserve.calculer(baseRayon, reserveMachine, baseRayon, reserveMachine,
                rayonCible, reserveSaisie);
        if (!m.accepte()) {
            return Saisie.refus(m.refus);
        }
        int quantite = m.versRayon ? m.quantite : -m.quantite;
        if (m.rayonApres + m.reserveApres != total) {
            return Saisie.refus("Calcul incohérent : rien n'a été enregistré.");
        }
        return new Saisie(null, quantite, m.rayonApres, m.reserveApres, reserveComptee);
    }

    /** Resultat de la cloture d'une ligne : un refus, ou les stocks a ecrire et les ecarts. */
    public static final class Cloture {
        public final String refus;
        public final int rayonApresMaj, reserveApresMaj, rayonFinal, reserveFinale, ecartRayon, ecartReserve;

        private Cloture(String refus, int rayonApresMaj, int reserveApresMaj, int rayonFinal, int reserveFinale) {
            this.refus = refus;
            this.rayonApresMaj = rayonApresMaj;
            this.reserveApresMaj = reserveApresMaj;
            this.rayonFinal = rayonFinal;
            this.reserveFinale = reserveFinale;
            this.ecartRayon = rayonFinal - rayonApresMaj;
            this.ecartReserve = reserveFinale - reserveApresMaj;
        }
    }

    /**
     * @param rayonMachine
     *            rayon en base a la cloture (les ventes faites pendant l'inventaire y sont)
     * @param reserveMachine
     *            reserve en base a la cloture
     * @param quantite
     *            quantite transferee saisie (positive vers le rayon)
     * @param reserveComptee
     *            reserve comptee, ou null
     * @param compte
     *            quantite comptee de la ligne
     * @param depart
     *            stock de depart de la ligne (deja decale de la MAJ)
     */
    public static Cloture cloturer(int rayonMachine, int reserveMachine, int quantite, Integer reserveComptee,
            int compte, int depart) {
        int rayonApresMaj = rayonMachine + quantite;
        int reserveApresMaj = reserveMachine - quantite;
        if (reserveApresMaj < 0) {
            return new Cloture("réserve insuffisante pour la MAJ (réserve " + reserveMachine + ", transfert " + quantite
                    + " vers le rayon)", 0, 0, 0, 0);
        }
        /* la cloture du rayon remplace le rayon par la quantite comptee seulement si elle differe du depart */
        boolean recompte = compte != depart;
        if (!recompte && rayonApresMaj < 0) {
            return new Cloture("rayon insuffisant pour la MAJ (rayon " + rayonMachine + ", transfert " + (-quantite)
                    + " vers la réserve)", 0, 0, 0, 0);
        }
        int rayonFinal = recompte ? compte : rayonApresMaj;
        int reserveFinale = reserveComptee != null ? reserveComptee : reserveApresMaj;
        return new Cloture(null, rayonApresMaj, reserveApresMaj, rayonFinal, reserveFinale);
    }

    /** Ce que la ligne affiche, par exemple « MAJ : 16 / 14 · réserve comptée 11 (−3) » ; vide sans rien. */
    public static String libelle(int quantite, int rayonApres, int reserveDeduite, Integer reserveComptee) {
        StringBuilder b = new StringBuilder();
        if (quantite != 0) {
            b.append("MAJ : ").append(rayonApres).append(" / ").append(reserveDeduite);
        }
        if (reserveComptee != null) {
            int ecart = reserveComptee - reserveDeduite;
            b.append(b.length() > 0 ? " · réserve comptée " : "Réserve comptée ").append(reserveComptee).append(" (")
                    .append(ecart > 0 ? "+" + ecart : ecart < 0 ? "−" + (-ecart) : "0").append(')');
        }
        return b.toString();
    }

    /** Une ligne du rapport des MAJ de l'inventaire. */
    public static final class LigneRapport {
        public final String cip, designation, auteur, saisie;
        public final int rayonAvant, reserveAvant, rayonApres, reserveDeduite;
        public final Integer reserveComptee, ecartReserve;

        public LigneRapport(String cip, String designation, int rayonAvant, int reserveAvant, int rayonApres,
                int reserveDeduite, Integer reserveComptee, Integer ecartReserve, String auteur, String saisie) {
            this.cip = cip == null ? "" : cip;
            this.designation = designation == null ? "" : designation;
            this.rayonAvant = rayonAvant;
            this.reserveAvant = reserveAvant;
            this.rayonApres = rayonApres;
            this.reserveDeduite = reserveDeduite;
            this.reserveComptee = reserveComptee;
            this.ecartReserve = ecartReserve;
            this.auteur = auteur == null ? "" : auteur;
            this.saisie = saisie == null ? "" : saisie;
        }
    }

    public static final String[] ENTETES_RAPPORT = { "CIP", "Désignation", "Rayon avant", "Réserve avant",
            "Rayon après", "Réserve déduite", "Réserve comptée", "Écart réserve", "Saisi par", "Saisi le" };

    private static String signe(Integer v) {
        return v == null ? "" : v > 0 ? "+" + v : String.valueOf(v);
    }

    /** Sections du rapport : une ligne par produit dans l'ordre recu, puis le total (lignes, transferts, ecart). */
    public static java.util.List<rest.report.pdf.TableauPdf.Section> sectionsRapport(
            java.util.List<LigneRapport> lignes) {
        java.util.List<rest.report.pdf.TableauPdf.Section> out = new java.util.ArrayList<>();
        rest.report.pdf.TableauPdf.Section s = new rest.report.pdf.TableauPdf.Section();
        s.titre = "MAJ rapides et réserves comptées (" + lignes.size() + " ligne" + (lignes.size() > 1 ? "s" : "")
                + ")";
        s.entetes = ENTETES_RAPPORT;
        s.largeurs = new float[] { 8f, 24f, 6f, 6f, 6f, 7f, 7f, 6f, 14f, 10f };
        s.droite = new boolean[] { false, false, true, true, true, true, true, true, false, false };
        s.lignes = new java.util.ArrayList<>();
        int versRayon = 0, versReserve = 0, ecart = 0;
        for (LigneRapport l : lignes) {
            s.lignes.add(new String[] { l.cip, l.designation, String.valueOf(l.rayonAvant),
                    String.valueOf(l.reserveAvant), String.valueOf(l.rayonApres), String.valueOf(l.reserveDeduite),
                    l.reserveComptee == null ? "" : String.valueOf(l.reserveComptee), signe(l.ecartReserve), l.auteur,
                    l.saisie });
            int q = l.rayonApres - l.rayonAvant;
            if (q > 0) {
                versRayon += q;
            } else {
                versReserve -= q;
            }
            ecart += l.ecartReserve == null ? 0 : l.ecartReserve;
        }
        out.add(s);
        rest.report.pdf.TableauPdf.Section t = new rest.report.pdf.TableauPdf.Section();
        t.titre = "Total";
        t.entetes = new String[] { "Lignes", "Vers le rayon", "Vers la réserve", "Écart réserve" };
        t.largeurs = new float[] { 10f, 14f, 14f, 14f };
        t.droite = new boolean[] { true, true, true, true };
        t.lignes = new java.util.ArrayList<>();
        t.lignes.add(new String[] { String.valueOf(lignes.size()), String.valueOf(versRayon),
                String.valueOf(versReserve), signe(ecart) });
        out.add(t);
        return out;
    }
}
