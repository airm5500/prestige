package rest.service.impl.mouvements;

import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;

/**
 * Demande mobile 81 (15/12) : quantites vendue, entree et « autres sorties » d'un produit sur une periode, pour le
 * pointage d'un BL et le controle de la reserve (« -5 » en rouge, « +3 » en vert a cote de la saisie).
 *
 * <p>
 * Regles :
 * <ul>
 * <li>vendue : ventes cloturees (comptant, assurance, carnet, depot), nettes des annulations de la periode ; jamais
 * negative. Une annulation de plus que les ventes de la periode (vente d'avant la periode annulee pendant) est une
 * entree en stock : elle passe dans {@code qteEntree}, la somme reste juste ;</li>
 * <li>entree : BL entres, ajustements positifs, deconditionnements positifs, transferts entrants (reserve -&gt; rayon
 * pour le rayon, rayon -&gt; reserve pour la reserve), ecart positif d'un inventaire ;</li>
 * <li>autres sorties : ajustements negatifs, perimes, retours fournisseur, deconditionnements negatifs, transferts
 * sortants, ecart negatif d'un inventaire.</li>
 * </ul>
 * Toujours : {@code qteEntree - qteVendue - qteAutresSorties} = somme des mouvements de stock de la periode.
 */
public final class CumulMouvements {

    /* types de hmvtproduit (typemvtproduit.ID, voir util.DateConverter) */
    static final String ENTREE_EN_STOCK = "01";
    static final String VENTE = "02";
    static final String ANNULATION_DE_VENTE = "03";
    static final String INVENTAIRE = "04";
    static final String DECONDITIONNEMENT_POSITIF = "05";
    static final String DECONDITIONNEMENT_NEGATIF = "06";
    static final String AJUSTEMENT_NEGATIF = "07";
    static final String AJUSTEMENT_POSITIF = "08";
    static final String RETOUR_FOURNISSEUR = "09";
    static final String PERIME = "11";
    static final String VENTE_DEPOT_EXTENSION = "12";
    static final String ANNULATION_VENTE_DEPOT_EXTENSION = "14";

    /* types de t_mouvement_reserve */
    static final String ASSORT = "ASSORT";
    static final String REASSORT = "REASSORT";

    /** Ventes nettes des annulations (signe). */
    private long ventes;
    private long entrees;
    private long sorties;

    /**
     * Une ligne du suivi des mouvements (hmvtproduit) : le stock du rayon de l'emplacement.
     *
     * @param type
     *            typeMvt
     * @param qteMvt
     *            quantite du mouvement (negative pour une annulation de vente ou un ajustement negatif)
     * @param qteDebut
     *            stock avant
     * @param qteFinale
     *            stock apres
     */
    public CumulMouvements general(String type, int qteMvt, int qteDebut, int qteFinale) {
        String t = type == null ? "" : type.trim();
        switch (t) {
        case VENTE:
        case VENTE_DEPOT_EXTENSION:
            ventes += qteMvt;
            break;
        case ANNULATION_DE_VENTE:
        case ANNULATION_VENTE_DEPOT_EXTENSION:
            ventes -= Math.abs((long) qteMvt);
            break;
        case ENTREE_EN_STOCK:
        case AJUSTEMENT_POSITIF:
        case DECONDITIONNEMENT_POSITIF:
            entrees += Math.abs((long) qteMvt);
            break;
        case RETOUR_FOURNISSEUR:
            // un retour sort sa quantite (positive) ; son annulation garde le type 09 avec une quantite negative
            // (RegleAnnulationStock.quantiteMouvementInverse) : le stock revient, c'est une entree
            ecart(-(long) qteMvt);
            break;
        case AJUSTEMENT_NEGATIF:
        case DECONDITIONNEMENT_NEGATIF:
        case PERIME:
            sorties += Math.abs((long) qteMvt);
            break;
        default:
            // inventaire (qteMvt = quantite comptee), UG rattrapees (15, negatives a l'annulation), fusions (16 a 19),
            // creation, retour
            // depot, type inconnu : le stock avant / apres
            ecart((long) qteFinale - qteDebut);
        }
        return this;
    }

    /**
     * Un transfert entre la reserve et le rayon (t_mouvement_reserve), vu du rayon : reassort = entree, assort = sortie
     * ; un autre type (ajustement de la reserve) ne change le rayon que de son stock avant / apres.
     */
    public CumulMouvements reserveVuDuRayon(String type, int qte, Integer rayonAvant, Integer rayonApres) {
        if (REASSORT.equals(type)) {
            entrees += Math.abs((long) qte);
        } else if (ASSORT.equals(type)) {
            sorties += Math.abs((long) qte);
        } else if (rayonAvant != null && rayonApres != null) {
            ecart((long) rayonApres - rayonAvant);
        }
        return this;
    }

    /**
     * Un mouvement de la reserve (t_mouvement_reserve), vu de la reserve : assort (rayon -&gt; reserve) = entree,
     * reassort = sortie, ajustement (inventaire de reserve, mise a jour) = son ecart.
     */
    public CumulMouvements reserve(String type, int qte, Integer reserveAvant, Integer reserveApres) {
        if (ASSORT.equals(type)) {
            entrees += Math.abs((long) qte);
        } else if (REASSORT.equals(type)) {
            sorties += Math.abs((long) qte);
        } else if (reserveAvant != null && reserveApres != null) {
            ecart((long) reserveApres - reserveAvant);
        }
        return this;
    }

    private void ecart(long d) {
        if (d > 0) {
            entrees += d;
        } else {
            sorties -= d;
        }
    }

    public int qteVendue() {
        return borne(Math.max(0, ventes));
    }

    public int qteEntree() {
        return borne(entrees + Math.max(0, -ventes));
    }

    public int qteAutresSorties() {
        return borne(sorties);
    }

    /** Somme des mouvements : ce dont le stock a bouge sur la periode. */
    public long variation() {
        return entrees - ventes - sorties;
    }

    private static int borne(long v) {
        return (int) Math.min(Integer.MAX_VALUE, Math.max(0, v));
    }

    /** Stock compte : le rayon (suivi des mouvements et transferts de reserve) ou la reserve. */
    public enum Stock {
        RAYON, RESERVE
    }

    /** Un mouvement lu en base : ligne de hmvtproduit ({@code reserve} faux) ou de t_mouvement_reserve. */
    public static final class Ligne {
        final boolean reserve;
        final String type;
        final LocalDateTime date;
        final int qte;
        final Integer avant;
        final Integer apres;
        final Integer reserveAvant;
        final Integer reserveApres;
        final String pkey;

        private Ligne(boolean reserve, String type, LocalDateTime date, int qte, Integer avant, Integer apres,
                Integer reserveAvant, Integer reserveApres, String pkey) {
            this.reserve = reserve;
            this.type = type;
            this.date = date;
            this.qte = qte;
            this.avant = avant;
            this.apres = apres;
            this.reserveAvant = reserveAvant;
            this.reserveApres = reserveApres;
            this.pkey = pkey;
        }

        /** Ligne de hmvtproduit : rayon de l'emplacement. */
        public static Ligne generale(String type, LocalDateTime date, int qteMvt, int qteDebut, int qteFinale,
                String pkey) {
            return new Ligne(false, type, date, qteMvt, qteDebut, qteFinale, null, null, pkey);
        }

        /** Ligne de t_mouvement_reserve : stocks du rayon et de la reserve avant / apres. */
        public static Ligne reserve(String type, LocalDateTime date, int qte, Integer rayonAvant, Integer rayonApres,
                Integer reserveAvant, Integer reserveApres) {
            return new Ligne(true, type, date, qte, rayonAvant, rayonApres, reserveAvant, reserveApres, null);
        }
    }

    /**
     * Cumul d'un produit sur sa periode : mouvements retenus par {@link #dansPeriode}, sauf l'entree en stock des
     * lignes de BL exclues (le BL pointe, deja compte dans le stock theorique).
     *
     * @param entreesExclues
     *            identifiants de lignes de BL (pkey de l'entree en stock) a ne pas compter ; vide : aucune
     */
    public static CumulMouvements cumuler(Stock stock, Iterable<Ligne> lignes, LocalDateTime depuis,
            LocalDateTime jusqua, java.util.Set<String> entreesExclues) {
        CumulMouvements c = new CumulMouvements();
        for (Ligne l : lignes) {
            if (!dansPeriode(l.date, depuis, jusqua)) {
                continue;
            }
            if (stock == Stock.RESERVE) {
                if (l.reserve) {
                    c.reserve(l.type, l.qte, l.reserveAvant, l.reserveApres);
                }
            } else if (l.reserve) {
                c.reserveVuDuRayon(l.type, l.qte, l.avant, l.apres);
            } else if (!(ENTREE_EN_STOCK.equals(l.type) && entreesExclues != null && entreesExclues.contains(l.pkey))) {
                c.general(l.type, l.qte, l.avant == null ? 0 : l.avant, l.apres == null ? 0 : l.apres);
            }
        }
        return c;
    }

    /**
     * Mouvement retenu : date strictement apres le debut de la periode (a la seconde, les dates des mouvements etant a
     * la seconde) et au plus tard a sa fin.
     */
    public static boolean dansPeriode(LocalDateTime date, LocalDateTime depuis, LocalDateTime jusqua) {
        return date != null && depuis != null && jusqua != null && date.isAfter(depuis.truncatedTo(ChronoUnit.SECONDS))
                && !date.isAfter(jusqua);
    }
}
