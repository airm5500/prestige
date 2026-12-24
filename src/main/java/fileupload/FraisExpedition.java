package fileupload;

import java.util.List;
import javax.persistence.EntityManager;
import org.apache.commons.lang3.StringUtils;

/**
 * Plan du 17/12, point 7 : ligne de frais d'expedition d'une facture de grossiste (UBIPHARM : CIP 9905512, « Frais
 * expedition »).
 * <ul>
 * <li>le grossiste l'active sur sa fiche (« Ajout frais d'expédition ») avec le code de la ligne ;</li>
 * <li>a l'import, une ligne dont le code est EXACTEMENT ce code (espaces de bord et casse ignores ; 99055120 n'est pas
 * 9905512) n'est ni un produit ni une ligne a reconcilier : son montant (quantite x prix d'achat) est cumule ;</li>
 * <li>le HT de la facture ({@link MontantsBl}) comprend deja ces frais ; la commande, elle, n'a que les produits : le
 * BL est « Prêt » quand HT de la facture = montant de la commande + frais ({@link #montantAttendu}).</li>
 * </ul>
 * Case non cochee : rien ne change (la ligne reste une ligne inconnue, a reconcilier, comme avant).
 * <p>
 * Demande du 24/12 : les frais se saisissent aussi a la main (« Créer BL » et entree en stock). Case cochee, ils sont
 * obligatoires : un BL sans frais renseignes ne se cree pas et n'entre pas en stock. « Renseignes » = lus a l'import ou
 * saisis, 0 compris : la commande porte alors une valeur (t_order.int_FRAIS_EXPEDITION_IMPORT non NULL), ou le bon un
 * montant. Ils restent COMPRIS dans le HT de la facture, jamais ajoutes une seconde fois.
 */
public final class FraisExpedition {

    public static final String CODE_DEFAUT = "9905512";

    /** Refus : case cochee et frais non renseignes. */
    public static final String CODE_OBLIGATOIRES = "FRAIS_EXPEDITION_OBLIGATOIRES";
    /** Refus : frais negatifs, ou superieurs au HT qui les comprend. */
    public static final String CODE_INVALIDES = "FRAIS_EXPEDITION_INVALIDES";
    public static final String MSG_OBLIGATOIRES = "Frais d'expédition obligatoires pour ce grossiste : saisissez le montant de la facture (0 s'il n'y en a pas).";
    public static final String A_SAISIR = "frais d'expédition absents du fichier, à saisir avant l'entrée en stock";

    private final boolean actif;
    private final String code;
    private long montant;
    private int lignes;

    public FraisExpedition(boolean actif, String code) {
        this.actif = actif;
        this.code = StringUtils.trimToNull(code);
    }

    /** Reglage du grossiste ; inactif si le grossiste est inconnu ou la colonne absente. */
    public static FraisExpedition du(EntityManager em, String grossisteId) {
        if (em == null || grossisteId == null) {
            return new FraisExpedition(false, null);
        }
        try {
            @SuppressWarnings("unchecked")
            List<Object[]> r = em
                    .createNativeQuery("SELECT bool_FRAIS_EXPEDITION, str_CODE_FRAIS_EXPEDITION"
                            + " FROM t_grossiste WHERE lg_GROSSISTE_ID = ?1")
                    .setParameter(1, grossisteId).getResultList();
            if (r.isEmpty() || r.get(0)[0] == null) {
                return new FraisExpedition(false, null);
            }
            Object a = r.get(0)[0];
            boolean actif = a instanceof Boolean ? (Boolean) a : ((Number) a).intValue() == 1;
            return new FraisExpedition(actif, (String) r.get(0)[1]);
        } catch (RuntimeException e) {
            return new FraisExpedition(false, null);
        }
    }

    public boolean isActif() {
        return actif;
    }

    /** Vrai si la ligne de ce code est la ligne de frais du grossiste. */
    public boolean estFrais(String codeLigne) {
        String c = StringUtils.trimToNull(codeLigne);
        return actif && code != null && c != null && c.equalsIgnoreCase(code);
    }

    /** Prend la ligne si c'est la ligne de frais (son montant est cumule) ; faux sinon (ligne ordinaire). */
    public boolean prendre(String codeLigne, long quantite, long prixAchat) {
        if (!estFrais(codeLigne)) {
            return false;
        }
        montant += quantite * prixAchat;
        lignes++;
        return true;
    }

    public long getMontant() {
        return montant;
    }

    public int getLignes() {
        return lignes;
    }

    /** Montant HT attendu de la facture : commande (produits) + frais. */
    public static long montantAttendu(long montantCommande, Long frais) {
        return montantCommande + (frais == null ? 0 : frais);
    }

    /** Refus d'un montant saisi (negatif, ou plus grand que le HT de la facture qui le comprend) ; null = admis. */
    public static String refusSaisie(long frais, long ht) {
        if (frais < 0) {
            return "Frais d'expédition invalides : le montant ne peut pas être négatif.";
        }
        return frais > ht ? "Les frais d'expédition dépassent le montant HT de la facture, qui les comprend." : null;
    }

    /**
     * HT du bon quand ses frais passent de {@code avant} (null = non renseignes) a {@code apres}. Le HT egal aux lignes
     * + anciens frais suit les nouveaux frais ; un autre HT est celui de la facture, saisi tel quel : il comprend deja
     * les frais et ne bouge pas (jamais comptes deux fois).
     */
    public static long htApres(long ht, long lignes, Long avant, long apres) {
        return ht == montantAttendu(lignes, avant) ? montantAttendu(lignes, apres) : ht;
    }

    /** Case cochee, frais ni lus ni saisis (0 saisi expres : commande non null) : il faut les demander. */
    public static boolean aSaisir(boolean actif, Long fraisCommande, long fraisBon) {
        return actif && fraisCommande == null && fraisBon == 0;
    }

    /** Frais ranges sur la commande (lus a l'import, ou saisis) ; null = non renseignes. */
    public static Long deLaCommande(EntityManager em, String orderId) {
        List<?> r = em.createNativeQuery("SELECT int_FRAIS_EXPEDITION_IMPORT FROM t_order WHERE lg_ORDER_ID = ?1")
                .setParameter(1, orderId).getResultList();
        return r.isEmpty() || r.get(0) == null ? null : Long.valueOf(((Number) r.get(0)).longValue());
    }

    /** Frais ranges sur le bon (compris dans son HT). */
    public static long duBon(EntityManager em, String bonId) {
        List<?> r = em
                .createNativeQuery("SELECT int_FRAIS_EXPEDITION FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = ?1")
                .setParameter(1, bonId).getResultList();
        return r.isEmpty() || r.get(0) == null ? 0 : ((Number) r.get(0)).longValue();
    }

    /**
     * Range les frais sur le bon et sur sa commande : un 0 saisi s'y distingue d'un oubli, et si le BL est supprime la
     * commande rouverte propose la derniere valeur, pas une ancienne.
     */
    public static void enregistrerSurBon(EntityManager em, String bonId, String orderId, long frais) {
        em.createNativeQuery("UPDATE t_bon_livraison SET int_FRAIS_EXPEDITION = ?1 WHERE lg_BON_LIVRAISON_ID = ?2")
                .setParameter(1, frais).setParameter(2, bonId).executeUpdate();
        em.createNativeQuery("UPDATE t_order SET int_FRAIS_EXPEDITION_IMPORT = ?1 WHERE lg_ORDER_ID = ?2")
                .setParameter(1, frais).setParameter(2, orderId).executeUpdate();
    }

    /** Code saisi sur la fiche : lettres et chiffres, 20 au plus ; vide = code par defaut ; illisible = null. */
    public static String codeValide(String brut) {
        String s = StringUtils.trimToEmpty(brut);
        if (s.isEmpty()) {
            return CODE_DEFAUT;
        }
        return s.matches("[A-Za-z0-9]{1,20}") ? s : null;
    }

    /** Range les frais lus sur la commande (NULL si le fichier n'a pas de ligne de frais). */
    public static void enregistrer(EntityManager em, String orderId, FraisExpedition f) {
        if (f == null || f.lignes == 0) {
            return;
        }
        em.createNativeQuery("UPDATE t_order SET int_FRAIS_EXPEDITION_IMPORT = ?1 WHERE lg_ORDER_ID = ?2")
                .setParameter(1, f.montant).setParameter(2, orderId).executeUpdate();
    }
}
