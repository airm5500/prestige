package rest.service.impl;

/**
 * Plan du 08/12, point 4 : regle de calcul d'une MAJ rapide de la reserve (onglet MAJ RAPIDES), sans base ni
 * transaction pour etre verifiee seule (MajRapideReserveCoherenceTest).
 *
 * <p>
 * L'utilisateur saisit le nouveau stock rayon OU la nouvelle reserve, l'autre se deduit : le total rayon + reserve est
 * toujours atteint, jamais depasse. S'il saisit les deux, leur somme doit valoir le total. Les valeurs affichees a
 * l'ecran sont rappelees : si le stock a bouge depuis (vente, autre poste), rien n'est fait et les valeurs actuelles
 * sont renvoyees.
 */
public final class MajRapideReserve {

    private MajRapideReserve() {
    }

    /** Resultat : soit un refus (motif), soit le mouvement a faire (sens et quantite) et les stocks apres. */
    public static final class Resultat {

        public final String refus;
        /** true : de la reserve vers le rayon (REASSORT) ; false : du rayon vers la reserve (ASSORT). */
        public final boolean versRayon;
        public final int quantite;
        public final int rayonApres;
        public final int reserveApres;

        private Resultat(String refus, boolean versRayon, int quantite, int rayonApres, int reserveApres) {
            this.refus = refus;
            this.versRayon = versRayon;
            this.quantite = quantite;
            this.rayonApres = rayonApres;
            this.reserveApres = reserveApres;
        }

        public boolean accepte() {
            return refus == null;
        }

        static Resultat refus(String motif) {
            return new Resultat(motif, false, 0, 0, 0);
        }
    }

    /**
     * @param rayonVu
     *            stock rayon affiche a l'ecran (obligatoire)
     * @param reserveVu
     *            stock reserve affiche a l'ecran (obligatoire)
     * @param rayonActuel
     *            stock rayon en base, lu sous verrou
     * @param reserveActuel
     *            stock reserve en base, lu sous verrou
     * @param rayonCible
     *            nouveau stock rayon saisi (null : deduit de la reserve)
     * @param reserveCible
     *            nouvelle reserve saisie (null : deduite du rayon)
     */
    public static Resultat calculer(Integer rayonVu, Integer reserveVu, int rayonActuel, int reserveActuel,
            Integer rayonCible, Integer reserveCible) {
        if (rayonActuel < 0 || reserveActuel < 0) {
            return Resultat.refus("Stock négatif en base (rayon " + rayonActuel + ", réserve " + reserveActuel
                    + ") : à corriger par un inventaire.");
        }
        // Contre-verification Codex, point 3 : les valeurs vues sont obligatoires, sinon le controle serait contourne.
        if (rayonVu == null || reserveVu == null) {
            return Resultat.refus("Valeurs affichées manquantes : rechargez le produit puis validez de nouveau.");
        }
        if (rayonVu != rayonActuel || reserveVu != reserveActuel) {
            return Resultat.refus("Le stock a changé depuis l'affichage (rayon " + rayonActuel + ", réserve "
                    + reserveActuel + ") : vérifiez puis validez de nouveau.");
        }
        int total = rayonActuel + reserveActuel;
        if (rayonCible == null && reserveCible == null) {
            return Resultat.refus("Saisissez le nouveau stock rayon ou la nouvelle réserve.");
        }
        if ((rayonCible != null && rayonCible < 0) || (reserveCible != null && reserveCible < 0)) {
            return Resultat.refus("Un stock ne peut pas être négatif.");
        }
        int rayon;
        int reserve;
        if (rayonCible != null && reserveCible != null) {
            if (rayonCible + reserveCible != total) {
                return Resultat.refus("Rayon + réserve doit faire " + total + " (stock total du produit) : "
                        + rayonCible + " + " + reserveCible + " = " + (rayonCible + reserveCible) + ".");
            }
            rayon = rayonCible;
            reserve = reserveCible;
        } else if (rayonCible != null) {
            if (rayonCible > total) {
                return Resultat.refus("Le rayon ne peut pas dépasser le stock total (" + total + ").");
            }
            rayon = rayonCible;
            reserve = total - rayonCible;
        } else {
            if (reserveCible > total) {
                return Resultat.refus("La réserve ne peut pas dépasser le stock total (" + total + ").");
            }
            reserve = reserveCible;
            rayon = total - reserveCible;
        }
        int ecart = rayon - rayonActuel;
        if (ecart == 0) {
            return Resultat.refus("Rien à changer : le rayon et la réserve ont déjà ces valeurs.");
        }
        return new Resultat(null, ecart > 0, Math.abs(ecart), rayon, reserve);
    }
}
