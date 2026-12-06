package rest.service.kit;

import commonTasks.dto.KitVenteParams;
import dal.Kit;
import dal.KitComposant;
import dal.KitVente;
import dal.TPreenregistrement;
import dal.TUser;
import java.time.LocalDateTime;
import java.util.List;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.annotation.Resource;
import javax.ejb.EJB;
import javax.ejb.SessionContext;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.LockModeType;
import javax.persistence.PersistenceContext;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONArray;
import org.json.JSONObject;
import rest.service.SalesService;
import util.DateCommonUtils;

/**
 * Vente par kit (05/12/2026) : le kit dans l'ecran de vente.
 * <ul>
 * <li>ajouter : le code scanne ou tape donne une ligne par composant (quantite x nombre de kits), rattachees a une
 * trace kit_vente ; la vente est creee si c'est le premier article ; le meme kit scanne de nouveau augmente le nombre
 * de kits ;</li>
 * <li>changer le nombre de kits : toutes les lignes suivent ; retirer : le kit entier ;</li>
 * <li>controles serveur : parametre a 1, comptant ou carnet seulement (jamais assurance, depot ni proforma), kit actif,
 * nombre 1 a 999, stock de chaque composant (toutes ses boites dans la vente), prix relu sur la fiche. Un refus annule
 * tout (aucune ligne a moitie ajoutee).</li>
 * </ul>
 */
@Stateless
public class KitVenteService {

    private static final Logger LOG = Logger.getLogger(KitVenteService.class.getName());

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;
    @Resource
    private SessionContext contexte;
    @EJB
    private SalesService salesService;
    @EJB
    private KitService kitService;
    @EJB
    private KitTraceService kitTraceService;

    private JSONObject refus(String msg) {
        contexte.setRollbackOnly();
        return new JSONObject().put("success", false).put("msg", msg);
    }

    private static String emplacement(TUser u) {
        return u != null && u.getLgEMPLACEMENTID() != null ? u.getLgEMPLACEMENTID().getLgEMPLACEMENTID() : "1";
    }

    /** Kit vendable par son code, ou motif du refus (dans « msg »). */
    private Object kitVendable(String code) {
        if (!kitTraceService.venteParKitActive()) {
            return "La vente par kit est désactivée (paramètre KEY_VENTE_PAR_KIT).";
        }
        Kit k = kitService.parCode(code);
        if (k == null) {
            return "Aucun produit ni kit ne porte ce code.";
        }
        if (kitTraceService.kitDesactive(k)) {
            return "Le kit « " + k.getLibelle() + " » est désactivé.";
        }
        return k;
    }

    /**
     * Retour du 06/12 (kit, point 2 : « je ne le retrouve pas a la vente ») : kits proposes par la recherche d'article
     * de l'ecran de vente, ceux dont le code ou le nom contient le texte tape (2 caracteres au moins). Seulement les
     * kits actifs non archives, et rien si la vente par kit est desactivee. Chaque kit : code, nom, prix du kit (somme
     * des prix de la fiche x quantites) et nombre de kits que le stock permet. Lecture seule.
     */
    public JSONArray rechercher(TUser u, String texte, int max) {
        JSONArray l = new JSONArray();
        String t = StringUtils.trimToEmpty(texte);
        if (t.length() < 2 || !kitTraceService.venteParKitActive()) {
            return l;
        }
        String motif = "%"
                + t.toUpperCase(java.util.Locale.ROOT).replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
                + "%";
        List<Kit> kits = em
                .createQuery(
                        "SELECT k FROM Kit k WHERE k.codeActif IS NOT NULL AND k.statut = :actif"
                                + " AND (UPPER(k.code) LIKE :m OR UPPER(k.libelle) LIKE :m) ORDER BY k.libelle",
                        Kit.class)
                .setParameter("actif", Kit.ACTIF).setParameter("m", motif).setMaxResults(Math.max(1, max))
                .getResultList();
        String emp = emplacement(u);
        for (Kit k : kits) {
            int prix = 0;
            for (KitComposant c : k.getComposants()) {
                prix += (c.getProduit().getIntPRICE() == null ? 0 : c.getProduit().getIntPRICE()) * c.getQuantite();
            }
            l.put(new JSONObject().put("lgFAMILLEID", "KIT-" + k.getId()).put("intCIP", k.getCode())
                    .put("strNAME", k.getLibelle()).put("strDESCRIPTION", k.getLibelle()).put("strLIBELLEE", "")
                    .put("intPRICE", prix).put("intNUMBERAVAILABLE", kitService.disponibilite(k, emp))
                    .put("kitCode", k.getCode()).put("kitId", k.getId()));
        }
        return l;
    }

    /**
     * Le code tape ou scanne, inconnu comme produit, est-il un kit vendable ? Lecture seule (l'ecran ne l'appelle que
     * si aucun produit ne porte ce code).
     */
    public JSONObject chercher(TUser u, String code, String typeVenteId) {
        Object o = kitVendable(code);
        if (o instanceof String) {
            return new JSONObject().put("success", false).put("kit", false).put("msg", o);
        }
        Kit k = (Kit) o;
        String refusType = KitTraceService.refusType(typeVenteId);
        JSONArray comp = new JSONArray();
        int prix = 0;
        for (KitComposant c : k.getComposants()) {
            int pu = c.getProduit().getIntPRICE() == null ? 0 : c.getProduit().getIntPRICE();
            prix += pu * c.getQuantite();
            comp.put(new JSONObject().put("libelle", c.getProduit().getStrNAME()).put("cip", c.getProduit().getIntCIP())
                    .put("quantite", c.getQuantite()).put("prixUnitaire", pu));
        }
        return new JSONObject().put("success", refusType == null).put("kit", true)
                .put("msg", refusType == null ? "" : refusType)
                .put("data", new JSONObject().put("id", k.getId()).put("code", k.getCode())
                        .put("libelle", k.getLibelle()).put("version", k.getVersion()).put("prixKit", prix)
                        .put("disponible", kitService.disponibilite(k, emplacement(u))).put("composants", comp));
    }

    private KitVente kitEnCours(String venteId, Kit k) {
        List<KitVente> l = em.createQuery(
                "SELECT v FROM KitVente v WHERE v.venteId = ?1 AND v.kit = ?2" + " AND v.statut = 'EN_COURS'",
                KitVente.class).setParameter(1, venteId).setParameter(2, k).getResultList();
        return l.isEmpty() ? null : l.get(0);
    }

    /** Pose la part du kit dans la ligne de chaque composant pour ce nombre de kits. Motif du refus, ou null. */
    private String ecrireLignes(String venteId, KitVente kv, int nombre, String sauf) {
        for (KitComposant c : kv.getKit().getComposants()) {
            String produitId = c.getProduit().getLgFAMILLEID();
            if (produitId.equals(sauf)) {
                continue;
            }
            String r = salesService.ecrireKit(venteId, kv.getId(), produitId,
                    Math.multiplyExact(c.getQuantite(), nombre));
            if (r != null) {
                return r;
            }
        }
        return null;
    }

    private JSONObject reponse(String venteId, KitVente kv, String msg) {
        em.flush();
        TPreenregistrement tp = em.find(TPreenregistrement.class, venteId);
        em.refresh(tp);
        JSONObject data = new JSONObject().put("lgPREENREGISTREMENTID", tp.getLgPREENREGISTREMENTID())
                .put("strREF", tp.getStrREF()).put("intPRICE", tp.getIntPRICE())
                .put("intPRICEREMISE", tp.getIntPRICEREMISE())
                .put("dateHeureCreation", DateCommonUtils.formatDateHeureCreation(tp.getDtCREATED()));
        JSONObject kit = kv == null ? new JSONObject()
                : new JSONObject().put("kitVenteId", kv.getId()).put("libelle", kv.getKit().getLibelle())
                        .put("code", kv.getKit().getCode()).put("nombre", kv.getNombre());
        return new JSONObject().put("success", true).put("msg", msg).put("data", data).put("kit", kit);
    }

    /** Scan ou saisie du code d'un kit a l'ecran de vente (vente en cours, ou creee par ce premier article). */
    public JSONObject ajouter(TUser u, KitVenteParams params) {
        try {
            Object o = kitVendable(params.getKitCode());
            if (o instanceof String) {
                return refus((String) o);
            }
            Kit k = (Kit) o;
            int ajout = params.getNombre() <= 0 ? 1 : params.getNombre();
            String r = KitRegles.refusNombre(ajout);
            if (r != null) {
                return refus(r);
            }
            if (params.isDevis() || params.isDepot()) {
                return refus("Un kit se vend au comptant ou en carnet seulement (pas en proforma ni en dépôt).");
            }
            String venteId = StringUtils.trimToNull(params.getVenteId());
            if (venteId != null) {
                TPreenregistrement tp = em.find(TPreenregistrement.class, venteId, LockModeType.PESSIMISTIC_WRITE);
                String motif = tp == null ? "Cette vente n'existe plus : actualisez l'écran de vente."
                        : salesService.controleModificationPanier(venteId);
                if (motif != null) {
                    return refus(motif);
                }
                if (Boolean.TRUE.equals(tp.getBISCANCEL()) || "devis".equalsIgnoreCase(tp.getStrSTATUT())
                        || StringUtils.isNotEmpty(tp.getPkBrand())) {
                    return refus("Un kit se vend au comptant ou en carnet seulement (pas en proforma ni en dépôt).");
                }
                r = KitTraceService.refusType(tp.getLgTYPEVENTEID().getLgTYPEVENTEID());
                if (r != null) {
                    return refus(r);
                }
                KitVente kv = kitEnCours(venteId, k);
                if (kv != null) {
                    em.lock(kv, LockModeType.PESSIMISTIC_WRITE);
                    int nombre = kv.getNombre() + ajout;
                    r = KitRegles.refusNombre(nombre);
                    if (r == null) {
                        r = ecrireLignes(venteId, kv, nombre, null);
                    }
                    if (r != null) {
                        return refus(r);
                    }
                    kv.setNombre(nombre);
                    kv.setModifieLe(LocalDateTime.now());
                    return reponse(venteId, kv, "Kit « " + k.getLibelle() + " » : " + nombre + " kits.");
                }
                kv = nouveauKit(u, venteId, k, ajout);
                r = ecrireLignes(venteId, kv, ajout, null);
                if (r != null) {
                    return refus(r);
                }
                return reponse(venteId, kv, "Kit « " + k.getLibelle() + " » ajouté.");
            }
            /* premier article : la vente est creee avec le premier composant, puis le reste du kit */
            r = KitTraceService.refusType(params.getTypeVenteId());
            if (r != null) {
                return refus(r);
            }
            KitComposant premier = k.getComposants().get(0);
            params.setProduitId(premier.getProduit().getLgFAMILLEID());
            params.setQte(Math.multiplyExact(premier.getQuantite(), ajout));
            params.setQteServie(params.getQte());
            params.setQteUg(0);
            params.setItemPu(premier.getProduit().getIntPRICE());
            params.setLotScanne(null);
            JSONObject cree = "1".equals(params.getTypeVenteId()) ? salesService.createPreVente(params)
                    : salesService.createPreVenteVo(params);
            JSONObject data = cree.optJSONObject("data");
            if (!cree.optBoolean("success") || data == null) {
                return refus(cree.optString("msg", "La vente n'a pas pu être créée."));
            }
            venteId = data.getString("lgPREENREGISTREMENTID");
            KitVente kv = nouveauKit(u, venteId, k, ajout);
            salesService.rattacherPremiereLigneAuKit(venteId, kv.getId(), premier.getProduit().getLgFAMILLEID(),
                    params.getQte());
            em.flush();
            r = ecrireLignes(venteId, kv, ajout, premier.getProduit().getLgFAMILLEID());
            if (r != null) {
                return refus(r);
            }
            return reponse(venteId, kv, "Kit « " + k.getLibelle() + " » ajouté.");
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "ajout d'un kit a la vente", e);
            return refus("Erreur : le kit n'a pas été ajouté.");
        }
    }

    private KitVente nouveauKit(TUser u, String venteId, Kit k, int nombre) {
        KitVente kv = new KitVente();
        kv.setVenteId(venteId);
        kv.setKit(k);
        kv.setNombre(nombre);
        kv.setAjoutePar(u == null ? null : u.getLgUSERID());
        em.persist(kv);
        em.flush();
        return kv;
    }

    private KitVente kitDeVenteEnCours(String kitVenteId) {
        KitVente kv = StringUtils.isBlank(kitVenteId) ? null
                : em.find(KitVente.class, kitVenteId, LockModeType.PESSIMISTIC_WRITE);
        return kv != null && KitVente.EN_COURS.equals(kv.getStatut()) ? kv : null;
    }

    /** Nombre de kits change : toutes les lignes du kit suivent (le kit reste entier). */
    public JSONObject changerNombre(String kitVenteId, int nombre) {
        try {
            KitVente kv = kitDeVenteEnCours(kitVenteId);
            if (kv == null) {
                return refus("Ce kit n'est plus dans la vente : actualisez l'écran de vente.");
            }
            em.find(TPreenregistrement.class, kv.getVenteId(), LockModeType.PESSIMISTIC_WRITE);
            String r = salesService.controleModificationPanier(kv.getVenteId());
            if (r == null) {
                r = KitRegles.refusNombre(nombre);
            }
            if (r == null && nombre > kv.getNombre() && kitTraceService.kitDesactive(kv.getKit())) {
                r = "Le kit « " + kv.getKit().getLibelle() + " » est désactivé : son nombre ne peut que baisser.";
            }
            if (r == null && !kitTraceService.venteParKitActive()) {
                r = "La vente par kit est désactivée (paramètre KEY_VENTE_PAR_KIT) : retirez le kit de la vente.";
            }
            if (r == null) {
                r = ecrireLignes(kv.getVenteId(), kv, nombre, null);
            }
            if (r != null) {
                return refus(r);
            }
            kv.setNombre(nombre);
            kv.setModifieLe(LocalDateTime.now());
            return reponse(kv.getVenteId(), kv, "Kit « " + kv.getKit().getLibelle() + " » : " + nombre + " kits.");
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "nombre de kits", e);
            return refus("Erreur : le nombre de kits n'a pas été changé.");
        }
    }

    /** Retire le kit entier de la vente en cours (toutes ses lignes et sa trace en cours). */
    public JSONObject retirer(String kitVenteId) {
        try {
            KitVente kv = kitDeVenteEnCours(kitVenteId);
            if (kv == null) {
                return refus("Ce kit n'est plus dans la vente : actualisez l'écran de vente.");
            }
            em.find(TPreenregistrement.class, kv.getVenteId(), LockModeType.PESSIMISTIC_WRITE);
            String r = salesService.controleModificationPanier(kv.getVenteId());
            if (r == null) {
                for (KitComposant c : kv.getKit().getComposants()) {
                    r = salesService.ecrireKit(kv.getVenteId(), kv.getId(), c.getProduit().getLgFAMILLEID(), 0);
                    if (r != null) {
                        break;
                    }
                }
            }
            if (r != null) {
                return refus(r);
            }
            em.flush();
            String venteId = kv.getVenteId();
            String libelle = kv.getKit().getLibelle();
            em.remove(kv);
            return reponse(venteId, null, "Kit « " + libelle + " » retiré de la vente.");
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "retrait d'un kit", e);
            return refus("Erreur : le kit n'a pas été retiré.");
        }
    }
}
