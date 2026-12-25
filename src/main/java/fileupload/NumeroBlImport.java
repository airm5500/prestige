package fileupload;

import java.util.List;
import java.util.Locale;
import org.apache.commons.lang3.StringUtils;
import rest.service.extranet.commun.BlSaisis;

/**
 * Demande du 01/12 (import de BL en masse, lot A) : numero de BL porte par une ligne du fichier d'un grossiste.
 * <ul>
 * <li>DPCI : colonne I (9e) ;</li>
 * <li>UBIPHARM (modele « LABOREX ») : colonne A (etablissement) + « - » + colonne B (n° de facture), ex. BKE-754695
 * ;</li>
 * <li>COPHARMED (plan du 15/12, point 6) : colonne B (« Numero Facture »), ex. 10-362477-00 ;</li>
 * <li>autres modeles : aucun numero (rien n'est lu).</li>
 * </ul>
 * Le numero est range comme {@code OrderServiceImpl.creerBonLivraison} range la reference d'un BL : espaces de bord
 * retires, majuscules. Un numero vide, ou de plus de {@link #LONGUEUR_MAX} caracteres, n'est pas retrouve (null).
 */
public final class NumeroBlImport {

    /** Longueur de la colonne t_order.str_REF_BL_IMPORT, et de la reference d'un BL. */
    public static final int LONGUEUR_MAX = 20;
    public static final String DPCI = "DPCI";
    public static final String UBIPHARM = "LABOREX";
    public static final String COPHARMED = "COPHARMED";

    private NumeroBlImport() {
    }

    /** Vrai si le modele d'import porte un numero de BL (DPCI, UBIPHARM, COPHARMED). */
    public static boolean modeleAvecNumero(String modele) {
        return DPCI.equals(modele) || UBIPHARM.equals(modele) || COPHARMED.equals(modele);
    }

    /**
     * Numero de BL de la ligne, ou null s'il n'est pas retrouve.
     *
     * @param modele
     *            nom du modele d'import (DPCI, LABOREX, COPHARMED…)
     * @param colonnes
     *            valeurs de la ligne, dans l'ordre du fichier
     */
    public static String lire(String modele, List<String> colonnes) {
        if (colonnes == null) {
            return null;
        }
        if (DPCI.equals(modele)) {
            return ranger(colonne(colonnes, 8));
        }
        if (COPHARMED.equals(modele)) {
            return ranger(colonne(colonnes, 1));
        }
        if (UBIPHARM.equals(modele)) {
            String etablissement = StringUtils.trimToNull(colonne(colonnes, 0));
            String facture = StringUtils.trimToNull(colonne(colonnes, 1));
            if (etablissement == null || facture == null) {
                return null;
            }
            return ranger(etablissement + "-" + facture);
        }
        return null;
    }

    /** Espaces de bord retires, majuscules ; null si vide ou trop long. */
    public static String ranger(String brut) {
        String s = StringUtils.trimToNull(brut);
        if (s == null || s.length() > LONGUEUR_MAX) {
            return null;
        }
        return s.toUpperCase(Locale.ROOT);
    }

    /**
     * Cle de comparaison sans tenir compte du separateur (BKE-765220 = BKE/765220 = bke 765220) : celle des BL saisis
     * de l'extranet ({@link BlSaisis#normal(String)}).
     */
    public static String cle(String numero) {
        return BlSaisis.normal(numero);
    }

    /**
     * Import d'une commande (un fichier, une commande) : la commande recoit le numero seulement si TOUTES les lignes
     * portent le meme numero.
     */
    public static final class NumerosDuFichier {
        private final java.util.Set<String> numeros = new java.util.LinkedHashSet<>();
        private boolean manquant;
        /* lot C : montants d'en-tete du BL (HT, TVA) ; null des qu'une ligne serait refusee par le decoupage */
        private MontantsBl montants = new MontantsBl();

        /** Lot C : numero et montants d'une ligne du fichier, lus avec les regles du decoupage. */
        public void ajouter(String modele, List<String> colonnes) {
            ajouter(lire(modele, colonnes));
            DecoupageBl.Ligne l = DecoupageBl.ligne(modele, 0, colonnes);
            if (l == null) {
                montants = null;
            } else if (montants != null) {
                montants.ajouter(l.getQuantite(), l.getPrixAchat(), l.getTaux());
            }
        }

        /** Demande du 23/12 : ligne deja lue par un modele regle ({@link ModeleFichier}). */
        public void ajouter(String numero, DecoupageBl.Ligne l, boolean avecPrix) {
            ajouter(numero);
            if (!avecPrix) {
                montants = null; // sans prix dans le fichier : montant inconnu, jamais 0
            } else if (montants != null) {
                montants.ajouter(l.getQuantite(), l.getPrixAchat(), l.getTaux());
            }
        }

        /** Montants du fichier quand il ne porte qu'un numero, sinon null. */
        public MontantsBl montants() {
            return unique() == null ? null : montants;
        }

        public void ajouter(String numero) {
            if (numero == null) {
                manquant = true;
            } else {
                numeros.add(numero);
            }
        }

        /** Le numero commun a toutes les lignes, ou null. */
        public String unique() {
            return !manquant && numeros.size() == 1 ? numeros.iterator().next() : null;
        }

        /** Nombre de numeros differents lus. */
        public int nombre() {
            return numeros.size();
        }
    }

    private static String colonne(List<String> colonnes, int i) {
        return i < colonnes.size() ? colonnes.get(i) : null;
    }
}
