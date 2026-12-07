package rest.service.impl.details;

import dal.TFamille;
import dal.TUser;
import java.util.ArrayList;
import java.util.Date;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ejb.EJB;
import javax.ejb.Stateless;
import javax.ejb.TransactionAttribute;
import javax.ejb.TransactionAttributeType;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import javax.persistence.Query;
import rest.service.ProduitService;
import rest.service.dto.CreationProduitDTO;
import rest.service.impl.details.ControleLigneDetail.Boite;
import rest.service.impl.details.ControleLigneDetail.Demande;
import rest.service.impl.details.ControleLigneDetail.Etat;
import rest.service.impl.details.ControleLigneDetail.Resultat;

/**
 * Gestion des details, lot 2 (04/12/2026) : lecture des boites, controle des lignes et ecriture d'un lot de fiches
 * detail en une seule transaction (tout ou rien). Appele par {@link CreateurMassifDetail}, qui gere l'idempotence et
 * l'historique des refus.
 */
@Stateless
public class EcritureLotDetail {

    private static final Logger LOG = Logger.getLogger(EcritureLotDetail.class.getName());
    public static final String CREE = "cree";
    public static final String REFUSE = "refuse";
    public static final String ECHEC = "echec";

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;
    @EJB
    private ProduitService produitService;

    /**
     * Controle de toutes les lignes, avec les faits lus en base en deux requetes. {@code verrouiller} : les boites sont
     * lues avec un verrou d'ecriture, dans l'ordre de leur identifiant (deux lots concurrents ne s'interbloquent pas,
     * le second relit l'etat laisse par le premier).
     */
    public List<LigneLotDetail> controler(List<Demande> demandes, boolean verrouiller) {
        Map<String, Boite> boites = lireBoites(demandes, verrouiller);
        Set<String> cipPris = cipDetailPris(boites.values());
        List<LigneLotDetail> lignes = new ArrayList<>();
        Set<String> boitesVues = new HashSet<>();
        Set<String> cipVus = new HashSet<>();
        int rang = 0;
        for (Demande d : demandes) {
            rang++;
            Boite b = d.boiteId == null ? null : boites.get(d.boiteId);
            boolean doublon = d.boiteId != null && !boitesVues.add(d.boiteId);
            String cipDetail = b == null ? null : b.cipDetail();
            boolean pris = cipDetail != null && cipPris.contains(cipDetail.toUpperCase(Locale.ROOT));
            Resultat r = ControleLigneDetail.controler(d, b, pris, doublon);
            if (r.etat == Etat.PRET && !cipVus.add(cipDetail.toUpperCase(Locale.ROOT))) {
                // deux boites differentes de meme CIP : un seul « CIP + D » possible
                r = ControleLigneDetail.controler(d, b, true, false);
            }
            lignes.add(new LigneLotDetail(rang, d, b, r));
        }
        return lignes;
    }

    /**
     * Cree toutes les fiches du lot ou aucune. Leve {@link LotDetailRefuse} (transaction annulee) si une ligne est
     * bloquee a la relecture sous verrou ou si une ecriture echoue. Renvoie l'identifiant du lot cree, ou celui du lot
     * deja cree avec la meme cle (double clic concurrent).
     */
    @TransactionAttribute(TransactionAttributeType.REQUIRED)
    public long creer(TUser user, String cle, List<Demande> demandes) {
        List<LigneLotDetail> lignes = controler(demandes, true);
        Long deja = lotCree(cle);
        if (deja != null) {
            return deja;
        }
        long bloquees = lignes.stream().filter(l -> !l.prete()).count();
        if (bloquees > 0) {
            throw new LotDetailRefuse(bloquees + " ligne(s) bloquée(s) : aucune fiche n'a été créée.", lignes, -1);
        }
        for (LigneLotDetail l : lignes) {
            try {
                // relue en base, jamais depuis le cache : la fiche de la boite est reecrite (marque, contenance)
                TFamille parent = em.find(TFamille.class, l.boite.id, java.util.Collections.singletonMap(
                        "javax.persistence.cache.retrieveMode", javax.persistence.CacheRetrieveMode.BYPASS));
                TFamille detail = produitService.creerFicheDetail(dto(parent, l), parent, l.controle.seuil);
                em.flush();
                l.detailId = detail.getLgFAMILLEID();
                l.etat = Etat.CREE;
                l.message = "";
            } catch (LotDetailRefuse e) {
                throw e;
            } catch (RuntimeException e) {
                LOG.log(Level.SEVERE, "creation en serie, ligne " + l.rang, e);
                l.etat = Etat.ECHEC;
                l.message = "Erreur à l'écriture de cette ligne : aucune fiche n'a été créée.";
                throw new LotDetailRefuse("Échec à la ligne " + l.rang + " : aucune fiche n'a été créée.", lignes,
                        l.rang);
            }
        }
        long lot = insererLot(user, cle, CREE, lignes.size(), lignes.size() + " fiche(s) détail créée(s).");
        insererLignes(lot, lignes);
        return lot;
    }

    /** Historique d'un lot non cree (refuse ou en echec), dans sa propre transaction : il survit a l'annulation. */
    @TransactionAttribute(TransactionAttributeType.REQUIRES_NEW)
    public long enregistrerIssue(TUser user, String cle, String statut, String message, List<LigneLotDetail> lignes) {
        long lot = insererLot(user, cle, statut, lignes.size(), message);
        insererLignes(lot, lignes);
        return lot;
    }

    /** Identifiant du lot cree avec cette cle, ou null. */
    /** Vrai si le lot a ete cree par cet utilisateur. */
    public boolean lotDe(long lotId, TUser user) {
        List<?> r = em.createNativeQuery("SELECT 1 FROM t_detail_creation_lot WHERE id = ?1 AND lg_USER_ID = ?2")
                .setParameter(1, lotId).setParameter(2, user == null ? "" : user.getLgUSERID()).getResultList();
        return !r.isEmpty();
    }

    public Long lotCree(String cle) {
        List<?> r = em.createNativeQuery("SELECT id FROM t_detail_creation_lot WHERE cle_succes = ?1")
                .setParameter(1, cle).getResultList();
        return r.isEmpty() ? null : ((Number) r.get(0)).longValue();
    }

    /**
     * Fiche detail construite comme la creation individuelle depuis la fiche de la boite : nom et CIP de la boite, prix
     * d'achat = prix d'achat detail, prix de vente = prix final, code EAN vide, seuils et reserve a 0.
     */
    private static CreationProduitDTO dto(TFamille parent, LigneLotDetail l) {
        CreationProduitDTO d = new CreationProduitDTO();
        d.setLgFamilleId(parent.getLgFAMILLEID());
        d.setStrDescription(parent.getStrNAME());
        d.setIntCip(parent.getIntCIP().trim());
        d.setIntQteDetail(l.demande.contenance);
        d.setIntPaf(l.controle.pafDetail);
        d.setIntPat(l.controle.pafDetail);
        d.setIntPrice(l.controle.prixFinal);
        d.setIntPriceTips(l.controle.prixFinal);
        d.setIntTauxMarque(parent.getIntTAUXMARQUE() == null ? 0 : parent.getIntTAUXMARQUE());
        d.setIntS(0);
        d.setIntT(parent.getIntT());
        d.setIntEan13("");
        d.setStrCodeRemise(parent.getStrCODEREMISE());
        d.setStrCodeTauxRemboursement(parent.getStrCODETAUXREMBOURSEMENT());
        d.setLgZoneGeoId(parent.getLgZONEGEOID() == null ? null : parent.getLgZONEGEOID().getLgZONEGEOID());
        d.setBoolReserve(false);
        return d;
    }

    private Map<String, Boite> lireBoites(List<Demande> demandes, boolean verrouiller) {
        List<String> ids = new ArrayList<>();
        for (Demande d : demandes) {
            if (d.boiteId != null && !ids.contains(d.boiteId)) {
                ids.add(d.boiteId);
            }
        }
        Map<String, Boite> boites = new HashMap<>();
        if (ids.isEmpty()) {
            return boites;
        }
        ids.sort(null);
        String in = marqueurs(ids.size(), 1);
        if (verrouiller) {
            Query verrou = em.createNativeQuery("SELECT lg_FAMILLE_ID FROM t_famille WHERE lg_FAMILLE_ID IN (" + in
                    + ") ORDER BY lg_FAMILLE_ID FOR UPDATE");
            lier(verrou, ids, 1).getResultList();
        }
        Query q = em.createNativeQuery("SELECT f.lg_FAMILLE_ID, f.int_CIP, f.str_NAME, f.str_STATUT, "
                + "COALESCE(f.bool_DECONDITIONNE, 0), COALESCE(f.bool_DECONDITIONNE_EXIST, 0), f.int_PAF, f.int_PRICE, "
                + "EXISTS (SELECT 1 FROM t_famille d WHERE d.lg_FAMILLE_PARENT_ID = f.lg_FAMILLE_ID "
                + "AND d.lg_FAMILLE_ID <> f.lg_FAMILLE_ID AND d.bool_DECONDITIONNE = 1 AND d.str_STATUT = 'enable'), "
                + "EXISTS (SELECT 1 FROM t_famille d WHERE d.lg_FAMILLE_PARENT_ID = f.lg_FAMILLE_ID "
                + "AND d.lg_FAMILLE_ID <> f.lg_FAMILLE_ID AND d.bool_DECONDITIONNE = 1 AND d.str_STATUT <> 'delete') "
                + "FROM t_famille f WHERE f.lg_FAMILLE_ID IN (" + in + ")");
        for (Object o : lier(q, ids, 1).getResultList()) {
            Object[] r = (Object[]) o;
            boolean actif = entier(r[8]) == 1;
            boolean marque = entier(r[5]) == 1 || entier(r[9]) == 1;
            boites.put((String) r[0],
                    new Boite((String) r[0], (String) r[1], (String) r[2], "enable".equals(r[3]), entier(r[4]) == 1,
                            marque, actif, r[6] == null ? null : entier(r[6]), r[7] == null ? null : entier(r[7])));
        }
        return boites;
    }

    /** Codes « CIP + D » deja portes par une fiche non supprimee ou par un code grossiste actif (en majuscules). */
    private Set<String> cipDetailPris(Iterable<Boite> boites) {
        List<String> cips = new ArrayList<>();
        for (Boite b : boites) {
            if (b.cip != null && !b.cip.trim().isEmpty()) {
                cips.add(b.cipDetail());
            }
        }
        Set<String> pris = new HashSet<>();
        if (cips.isEmpty()) {
            return pris;
        }
        int n = cips.size();
        Query q = em.createNativeQuery("SELECT int_CIP FROM t_famille WHERE str_STATUT <> 'delete' AND int_CIP IN ("
                + marqueurs(n, 1) + ") UNION SELECT str_CODE_ARTICLE FROM t_famille_grossiste "
                + "WHERE str_STATUT = 'enable' AND str_CODE_ARTICLE IN (" + marqueurs(n, n + 1) + ")");
        lier(q, cips, 1);
        lier(q, cips, n + 1);
        for (Object o : q.getResultList()) {
            if (o != null) {
                pris.add(o.toString().trim().toUpperCase(Locale.ROOT));
            }
        }
        return pris;
    }

    private long insererLot(TUser user, String cle, String statut, int nbLignes, String message) {
        em.createNativeQuery("INSERT INTO t_detail_creation_lot (cle, cle_succes, lg_USER_ID, lg_EMPLACEMENT_ID, "
                + "dt_CREATED, statut, nb_lignes, message) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)")
                .setParameter(1, cle).setParameter(2, CREE.equals(statut) ? cle : null)
                .setParameter(3, user.getLgUSERID()).setParameter(4, user.getLgEMPLACEMENTID().getLgEMPLACEMENTID())
                .setParameter(5, new Date()).setParameter(6, statut).setParameter(7, nbLignes)
                .setParameter(8, coupe(message, 400)).executeUpdate();
        return ((Number) em.createNativeQuery("SELECT LAST_INSERT_ID()").getSingleResult()).longValue();
    }

    private void insererLignes(long lot, List<LigneLotDetail> lignes) {
        for (LigneLotDetail l : lignes) {
            Boite b = l.boite;
            Resultat c = l.controle;
            em.createNativeQuery("INSERT INTO t_detail_creation_ligne (lot_id, rang, lg_FAMILLE_BOITE_ID, "
                    + "lg_FAMILLE_DETAIL_ID, cip_boite, cip_detail, contenance, paf_boite, prix_boite, paf_detail, "
                    + "prix_theorique, prix_propose, prix_final, prix_saisi, seuil, etat, message) VALUES (?1, ?2, ?3, "
                    + "?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17)").setParameter(1, lot)
                    .setParameter(2, l.rang).setParameter(3, coupe(l.demande.boiteId, 40)).setParameter(4, l.detailId)
                    .setParameter(5, b == null ? null : coupe(b.cip, 20))
                    .setParameter(6, b == null || b.cip == null ? null : coupe(b.cipDetail(), 21))
                    .setParameter(7, l.demande.contenance).setParameter(8, b == null ? null : b.paf)
                    .setParameter(9, b == null ? null : b.prix).setParameter(10, c.pafDetail)
                    .setParameter(11, c.prixTheorique).setParameter(12, c.prixPropose).setParameter(13, c.prixFinal)
                    .setParameter(14, l.demande.prixVente != null ? 1 : 0)
                    .setParameter(15, c.prixFinal == null ? l.demande.seuil : Integer.valueOf(c.seuil))
                    .setParameter(16, l.etat.name()).setParameter(17, coupe(l.message, 400)).executeUpdate();
        }
    }

    static String marqueurs(int n, int depuis) {
        StringBuilder s = new StringBuilder();
        for (int i = 0; i < n; i++) {
            s.append(i == 0 ? "" : ", ").append('?').append(depuis + i);
        }
        return s.toString();
    }

    private static Query lier(Query q, List<String> valeurs, int depuis) {
        for (int i = 0; i < valeurs.size(); i++) {
            q.setParameter(depuis + i, valeurs.get(i));
        }
        return q;
    }

    private static int entier(Object o) {
        if (o instanceof Boolean) {
            return ((Boolean) o) ? 1 : 0;
        }
        return o == null ? 0 : ((Number) o).intValue();
    }

    private static String coupe(String s, int max) {
        return s == null || s.length() <= max ? s : s.substring(0, max);
    }
}
