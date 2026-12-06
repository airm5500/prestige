package rest.service.impl.details;

/**
 * Gestion des details, lot 4 (05/12/2026) : calcul d'une ligne de l'onglet « Suggestion détail ». Classe pure, sans
 * base : tout le calcul est ici et verifie par {@code SuggestionDeconditionnementCoherenceTest}.
 * <p>
 * Formule validee (cahier, 10.3, precisee par Q12 le 05/12 : le stock apres l'operation doit depasser strictement le
 * seuil, sinon la ligne serait proposee de nouveau) : si seuil &gt; 0 et stock detail &le; seuil,
 * {@code boitesNecessaires = plafond((seuil - stock + 1) / contenance)} (au moins 1) et
 * {@code boitesProposees = min(necessaires, boites disponibles)}. Stock superieur au seuil ou seuil 0 : aucune
 * suggestion. Aucune boite : operation impossible, le manque est affiche. Lien, contenance ou stock incoherents :
 * anomalie, aucune proposition (Q5, proposition a : un stock negatif n'est jamais masque).
 */
public final class SuggestionDeconditionnement {

    public enum Etat {
        /** Assez de boites pour depasser le seuil. */
        A_DECONDITIONNER,
        /** Des boites, mais pas assez : quantite limitee, seuil non depasse. */
        BOITES_INSUFFISANTES,
        /** Aucune boite disponible : rien a faire. */
        AUCUNE_BOITE,
        /** Donnee incoherente : a corriger, aucune proposition. */
        ANOMALIE,
        /** Seuil 0 (desactivee) ou stock detail au-dessus du seuil. */
        SANS_SUGGESTION
    }

    /** Donnees lues pour un detail, sur l'emplacement de l'utilisateur. Une valeur nulle = absente. */
    public static final class Donnees {
        /** Boite liee au detail, active. */
        final boolean boiteActive;
        final boolean boiteTrouvee;
        final Integer seuil;
        final Integer contenance;
        final Integer stockDetail;
        final Integer stockBoite;
        /** Nombre de lignes de stock a cet emplacement (plus d'une : stock en double). */
        final int lignesStockDetail;
        final int lignesStockBoite;

        public Donnees(boolean boiteTrouvee, boolean boiteActive, Integer seuil, Integer contenance,
                Integer stockDetail, int lignesStockDetail, Integer stockBoite, int lignesStockBoite) {
            this.boiteTrouvee = boiteTrouvee;
            this.boiteActive = boiteActive;
            this.seuil = seuil;
            this.contenance = contenance;
            this.stockDetail = stockDetail;
            this.lignesStockDetail = lignesStockDetail;
            this.stockBoite = stockBoite;
            this.lignesStockBoite = lignesStockBoite;
        }
    }

    public static final class Resultat {
        public final Etat etat;
        /** Cause de l'anomalie ou alerte, en clair ; vide si rien a signaler. */
        public final String alerte;
        public final Integer besoin;
        public final Integer necessaires;
        public final Integer proposees;
        public final Integer unites;
        public final Integer stockApres;

        Resultat(Etat etat, String alerte, Integer besoin, Integer necessaires, Integer proposees, Integer unites,
                Integer stockApres) {
            this.etat = etat;
            this.alerte = alerte;
            this.besoin = besoin;
            this.necessaires = necessaires;
            this.proposees = proposees;
            this.unites = unites;
            this.stockApres = stockApres;
        }
    }

    private SuggestionDeconditionnement() {
    }

    /** Seuil lu : nul = 0 (jamais renseigne, decision du lot 1). */
    public static int seuil(Integer s) {
        return s == null ? 0 : s;
    }

    /** Cause d'anomalie, ou null si la ligne est coherente. */
    public static String anomalie(Donnees d) {
        if (!d.boiteTrouvee) {
            return "Boîte introuvable : le lien boîte / détail est rompu.";
        }
        if (!d.boiteActive) {
            return "Boîte désactivée : le lien boîte / détail n'est plus valide.";
        }
        if (d.contenance == null || d.contenance <= 1) {
            return "Contenance de la boîte invalide (" + (d.contenance == null ? "vide" : d.contenance)
                    + ") : elle doit être supérieure à 1.";
        }
        if (d.lignesStockDetail > 1) {
            return "Stock du détail en double sur cet emplacement.";
        }
        if (d.lignesStockBoite == 0 || d.stockBoite == null) {
            return "Boîte sans stock sur cet emplacement.";
        }
        if (d.lignesStockBoite > 1) {
            return "Stock de la boîte en double sur cet emplacement.";
        }
        if (d.stockDetail == null) {
            return "Détail sans stock sur cet emplacement.";
        }
        if (d.stockDetail < 0) {
            return "Stock du détail négatif (" + d.stockDetail + ") : à régulariser.";
        }
        if (d.stockBoite < 0) {
            return "Stock de la boîte négatif (" + d.stockBoite + ") : à régulariser.";
        }
        return null;
    }

    public static Resultat calculer(Donnees d) {
        int seuil = seuil(d.seuil);
        if (seuil <= 0) {
            return new Resultat(Etat.SANS_SUGGESTION, "Suggestion désactivée (seuil 0).", null, null, null, null, null);
        }
        String cause = anomalie(d);
        if (cause != null) {
            return new Resultat(Etat.ANOMALIE, cause, null, null, null, null, null);
        }
        int stock = d.stockDetail, contenance = d.contenance, dispo = d.stockBoite;
        if (stock > seuil) {
            return new Resultat(Etat.SANS_SUGGESTION, "", null, null, null, null, null);
        }
        int besoin = seuil - stock;
        /*
         * Q12 : plus petit n tel que stock + n x contenance > seuil, soit plafond((besoin + 1) / contenance) ; plafond
         * entier, sans flottant : (a + b - 1) / b pour a >= 1, b >= 2, donc toujours au moins 1
         */
        /* defaut n° 6 (Codex 06/12) : calcul en long ; seuil et contenance lus en base, sans borne */
        int necessaires = (int) (((long) besoin + contenance) / contenance);
        int proposees = Math.min(necessaires, dispo);
        long unitesLong = (long) proposees * contenance;
        if (unitesLong > Integer.MAX_VALUE || stock + unitesLong > Integer.MAX_VALUE) {
            return new Resultat(Etat.ANOMALIE, "Quantité de détail trop grande (contenance " + contenance + ", seuil "
                    + seuil + ") : à vérifier sur les fiches.", null, null, null, null, null);
        }
        int unites = (int) unitesLong;
        int apres = stock + unites;
        if (dispo == 0) {
            return new Resultat(Etat.AUCUNE_BOITE, "Aucune boîte disponible : déconditionnement impossible, "
                    + necessaires + " boîte(s) nécessaire(s).", besoin, necessaires, 0, 0, stock);
        }
        if (proposees < necessaires) {
            return new Resultat(Etat.BOITES_INSUFFISANTES,
                    "Boîtes insuffisantes : " + necessaires + " nécessaire(s), " + dispo
                            + " disponible(s) ; seuil non dépassé après l'opération (" + apres + " / " + seuil + ").",
                    besoin, necessaires, proposees, unites, apres);
        }
        return new Resultat(Etat.A_DECONDITIONNER, "", besoin, necessaires, proposees, unites, apres);
    }
}
