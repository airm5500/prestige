package rest.service.kit;

import dal.Kit;
import dal.KitVente;
import dal.KitVenteLigne;
import dal.TParameters;
import dal.TPreenregistrement;
import dal.TPreenregistrementDetail;
import dal.TUser;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.LockModeType;
import javax.persistence.PersistenceContext;
import org.apache.commons.lang3.StringUtils;

/**
 * Vente par kit (05/12/2026) : controles serveur et trace des kits a la cloture, a l'annulation et a la modification
 * d'une vente. Sans dependance vers le service des ventes (il l'appelle, pas l'inverse).
 * <ul>
 * <li>cloture refusee si la vente porte un kit et que le parametre est a 0, si elle est en assurance (ou depot), si un
 * kit est desactive, ou si un kit est incomplet (lignes = composants x nombre, au prix de la fiche, sans promotion)
 * ;</li>
 * <li>cloture acceptee : chaque kit passe a VENDU (qui, quand, montant = somme de ses lignes) ;</li>
 * <li>annulation : ANNULE (qui, quand, vente d'annulation) ; modification : REMPLACE par le kit de la copie.</li>
 * </ul>
 */
@Stateless
public class KitTraceService {

    public static final String PARAMETRE = "KEY_VENTE_PAR_KIT";

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    /** Parametre KEY_VENTE_PAR_KIT a 1 (absent, vide ou autre : desactivee). */
    public boolean venteParKitActive() {
        TParameters p = em.find(TParameters.class, PARAMETRE);
        return p != null && "1".equals(StringUtils.trimToEmpty(p.getStrVALUE()));
    }

    public List<KitVente> kitsDeLaVente(String venteId) {
        return em.createQuery("SELECT k FROM KitVente k WHERE k.venteId = ?1 ORDER BY k.ajouteLe", KitVente.class)
                .setParameter(1, venteId).getResultList();
    }

    /** La vente porte-t-elle un kit en cours ? */
    public boolean porteUnKit(String venteId) {
        Number n = (Number) em.createNativeQuery(
                "SELECT COUNT(*) FROM kit_vente WHERE lg_PREENREGISTREMENT_ID = ?1" + " AND statut = 'EN_COURS'")
                .setParameter(1, venteId).getSingleResult();
        return n.longValue() > 0;
    }

    /** Motif du refus d'ajouter un kit a cette vente pour son type, ou null. */
    public static String refusType(String typeVenteId) {
        return KitRegles.typeVenteAutorise(typeVenteId) ? null
                : "Un kit se vend au comptant ou en carnet seulement, jamais en assurance.";
    }

    /** Le kit (ou la version en cours de sa lignee) est-il desactive ? */
    public boolean kitDesactive(Kit k) {
        if (Kit.INACTIF.equals(k.getStatut()) || Kit.SUPPRIME.equals(k.getStatut())) {
            return true;
        }
        List<?> r = em
                .createNativeQuery("SELECT statut FROM kit WHERE (id = ?1 OR kit_racine_id = ?1)"
                        + " AND statut <> 'ARCHIVE' ORDER BY version DESC")
                .setParameter(1, k.racine()).setMaxResults(1).getResultList();
        /* retour du 06/12/2026 : un kit supprime se traite comme un kit desactive */
        return !r.isEmpty() && (Kit.INACTIF.equals(r.get(0)) || Kit.SUPPRIME.equals(r.get(0)));
    }

    public List<KitVenteLigne> parts(KitVente kv) {
        return em.createQuery("SELECT l FROM KitVenteLigne l WHERE l.kitVente = ?1", KitVenteLigne.class)
                .setParameter(1, kv).getResultList();
    }

    /**
     * Ecarts d'un kit de la vente : ses parts (produit, quantite) comparees a la version vendue, et la ligne de chaque
     * part (presente, assez de boites pour tous les kits, prix de la fiche, sans promotion, montant = pu x quantite).
     * Liste vide si le kit est complet.
     */
    public List<String> ecarts(KitVente kv, Map<String, TPreenregistrementDetail> lignes,
            Map<String, Integer> partsParLigne) {
        Map<String, Integer> quantites = new LinkedHashMap<>();
        List<String> e = new ArrayList<>();
        for (KitVenteLigne l : parts(kv)) {
            quantites.merge(l.getProduitId(), l.getQuantite(), Integer::sum);
            TPreenregistrementDetail d = lignes.get(l.getDetailId());
            if (d == null || !l.getProduitId().equals(d.getLgFAMILLEID().getLgFAMILLEID())) {
                e.add("ligne absente");
                continue;
            }
            int pu = d.getIntPRICEUNITAIR() == null ? 0 : d.getIntPRICEUNITAIR();
            if (d.getPromotionProduitId() != null || d.getIntPRICE() == null
                    || d.getIntPRICE() != pu * d.getIntQUANTITY()
                    || !java.util.Objects.equals(d.getLgFAMILLEID().getIntPRICE(), d.getIntPRICEUNITAIR())) {
                e.add(d.getLgFAMILLEID().getStrNAME() + " : prix de ligne modifié");
            }
            if (d.getIntQUANTITY() < partsParLigne.getOrDefault(d.getLgPREENREGISTREMENTDETAILID(), 0)) {
                e.add(d.getLgFAMILLEID().getStrNAME() + " : quantité de la ligne inférieure aux kits");
            }
        }
        for (String x : KitRegles.ecarts(KitService.composants(kv.getKit()), kv.getNombre(), quantites)) {
            e.add(x);
        }
        return e;
    }

    /**
     * Motif du refus de la cloture pour les kits, ou null (vente sans kit : toujours null, une seule lecture).
     */
    public String refusCloture(TPreenregistrement tp, List<TPreenregistrementDetail> lignes) {
        List<KitVente> kits = kitsDeLaVente(tp.getLgPREENREGISTREMENTID());
        if (kits.isEmpty()) {
            return null;
        }
        if (!venteParKitActive()) {
            return "La vente par kit est désactivée (paramètre KEY_VENTE_PAR_KIT) : retirez le kit de la vente.";
        }
        String type = tp.getLgTYPEVENTEID() == null ? null : tp.getLgTYPEVENTEID().getLgTYPEVENTEID();
        String refus = refusType(type);
        if (refus != null) {
            return refus + " Retirez le kit ou repassez la vente au comptant.";
        }
        Map<String, TPreenregistrementDetail> parId = new HashMap<>();
        for (TPreenregistrementDetail d : lignes) {
            parId.put(d.getLgPREENREGISTREMENTDETAILID(), d);
        }
        Map<String, Integer> partsParLigne = new HashMap<>();
        for (KitVente kv : kits) {
            for (KitVenteLigne l : parts(kv)) {
                partsParLigne.merge(l.getDetailId(), l.getQuantite(), Integer::sum);
            }
        }
        for (KitVente kv : kits) {
            if (!KitVente.EN_COURS.equals(kv.getStatut())) {
                return "Le kit « " + kv.getKit().getLibelle() + " » n'est plus en cours dans cette vente : actualisez"
                        + " l'écran.";
            }
            /* kit deja vendu, repris par la modification de sa vente : il reste valable meme desactive depuis */
            if (kv.getKitVenteOrigineId() == null && kitDesactive(kv.getKit())) {
                return "Le kit « " + kv.getKit().getLibelle() + " » a été désactivé : retirez-le de la vente.";
            }
            List<String> e = ecarts(kv, parId, partsParLigne);
            if (!e.isEmpty()) {
                return "Le kit « " + kv.getKit().getLibelle() + " » est incomplet (" + String.join(", ", e)
                        + ") : retirez le kit et scannez-le de nouveau.";
            }
        }
        return null;
    }

    /**
     * Cloture acceptee : les kits de la vente passent a VENDU ; chaque part garde le prix unitaire de sa ligne, le
     * montant du kit est la somme de ses parts (quantite x prix unitaire).
     */
    public void marquerVendus(TPreenregistrement tp, List<TPreenregistrementDetail> lignes, TUser u) {
        Map<String, TPreenregistrementDetail> parId = new HashMap<>();
        for (TPreenregistrementDetail d : lignes) {
            parId.put(d.getLgPREENREGISTREMENTDETAILID(), d);
        }
        for (KitVente kv : kitsDeLaVente(tp.getLgPREENREGISTREMENTID())) {
            if (!KitVente.EN_COURS.equals(kv.getStatut())) {
                continue;
            }
            em.lock(kv, LockModeType.PESSIMISTIC_WRITE);
            List<Integer> montants = new ArrayList<>();
            for (KitVenteLigne l : parts(kv)) {
                TPreenregistrementDetail d = parId.get(l.getDetailId());
                if (d != null && d.getIntPRICEUNITAIR() != null) {
                    l.setPrixUnitaire(d.getIntPRICEUNITAIR());
                }
                montants.add(Math.multiplyExact(l.getQuantite(), l.getPrixUnitaire()));
            }
            kv.setMontant(KitRegles.montant(montants));
            kv.setStatut(KitVente.VENDU);
            kv.setVenduPar(u == null ? null : u.getLgUSERID());
            kv.setVenduLe(LocalDateTime.now());
        }
    }

    /**
     * Annulation de la vente (ANNULE) ou modification (REMPLACE par la copie) : les kits vendus de la vente d'origine
     * gardent qui, quand et la vente qui les annule.
     */
    public void annulerKits(String venteId, TUser u, String venteAnnulationId, boolean remplace) {
        for (KitVente kv : kitsDeLaVente(venteId)) {
            if (!KitVente.VENDU.equals(kv.getStatut())) {
                continue;
            }
            em.lock(kv, LockModeType.PESSIMISTIC_WRITE);
            kv.setStatut(remplace ? KitVente.REMPLACE : KitVente.ANNULE);
            kv.setAnnulePar(u == null ? null : u.getLgUSERID());
            kv.setAnnuleLe(LocalDateTime.now());
            kv.setVenteAnnulationId(venteAnnulationId);
        }
    }

    /**
     * Copie de modification d'une vente close (lignes deja copiees) : chaque kit vendu de l'origine est repris dans la
     * copie (meme version, meme nombre, kit_vente_origine_id), avec sa part de la ligne copiee du meme produit.
     */
    public void copierKits(String venteOrigineId, String copieId, TUser u) {
        for (KitVente kv : kitsDeLaVente(venteOrigineId)) {
            if (!KitVente.VENDU.equals(kv.getStatut())) {
                continue;
            }
            KitVente c = new KitVente();
            c.setVenteId(copieId);
            c.setKit(kv.getKit());
            c.setNombre(kv.getNombre());
            c.setMontant(kv.getMontant());
            c.setAjoutePar(u == null ? null : u.getLgUSERID());
            c.setKitVenteOrigineId(kv.getId());
            em.persist(c);
            for (KitVenteLigne l : parts(kv)) {
                List<?> ligne = em
                        .createNativeQuery("SELECT lg_PREENREGISTREMENT_DETAIL_ID FROM t_preenregistrement_detail"
                                + " WHERE lg_PREENREGISTREMENT_ID = ?1 AND lg_FAMILLE_ID = ?2")
                        .setParameter(1, copieId).setParameter(2, l.getProduitId()).setMaxResults(1).getResultList();
                if (ligne.isEmpty()) {
                    continue;
                }
                KitVenteLigne p = new KitVenteLigne();
                p.setKitVente(c);
                p.setProduitId(l.getProduitId());
                p.setDetailId((String) ligne.get(0));
                p.setQuantite(l.getQuantite());
                p.setPrixUnitaire(l.getPrixUnitaire());
                em.persist(p);
            }
        }
    }

    /** Abandon d'une copie de modification : ses kits (jamais vendus) et leurs parts sont retires. */
    public void supprimerKitsEnCours(String venteId) {
        em.createNativeQuery("DELETE FROM kit_vente_ligne WHERE kit_vente_id IN (SELECT id FROM kit_vente WHERE"
                + " lg_PREENREGISTREMENT_ID = ?1 AND statut = 'EN_COURS')").setParameter(1, venteId).executeUpdate();
        em.createNativeQuery("DELETE FROM kit_vente WHERE lg_PREENREGISTREMENT_ID = ?1 AND statut = 'EN_COURS'")
                .setParameter(1, venteId).executeUpdate();
    }
}
