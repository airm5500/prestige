package rest.service.impl.dci;

import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import javax.persistence.Query;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONArray;
import org.json.JSONObject;
import rest.service.impl.dci.MiseAJourDci.Dci;
import rest.service.impl.dci.MiseAJourDci.DciRetenue;
import rest.service.impl.dci.MiseAJourDci.Lien;
import rest.service.impl.dci.MiseAJourDci.Ligne;
import rest.service.impl.dci.MiseAJourDci.Plan;
import rest.service.impl.dci.MiseAJourDci.Produit;
import rest.service.impl.dci.MiseAJourDci.Reconnu;

/**
 * Plan du 29/11, point 8 : apercu, application et annulation de la mise a jour des DCI des produits (regles dans
 * {@link MiseAJourDci}). Chaque application est un lot (t_dci_maj_*) qui garde les liens d'avant : la derniere mise a
 * jour peut etre annulee depuis l'onglet.
 */
@Stateless
public class MiseAJourDciService {

    static final int PAQUET = 500;
    /** Produits detailles dans l'apercu (au-dela, seuls les nombres sont donnes). */
    static final int APERCU_MAX = 20000;

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    /** Base lue : produits, DCI, liens, et pour l'affichage CIP et noms. */
    static final class Base {
        final List<Produit> produits = new ArrayList<>();
        final List<Dci> dcis = new ArrayList<>();
        final List<Lien> liens = new ArrayList<>();
        final Map<String, String> cip = new HashMap<>();
        final Map<String, Dci> dciParId = new HashMap<>();
        final Map<String, List<Lien>> liensParProduit = new HashMap<>();
    }

    private static String s(Object o) {
        return o == null ? "" : o.toString();
    }

    Base lireBase() {
        Base b = new Base();
        for (Object o : em.createNativeQuery(
                "SELECT lg_FAMILLE_ID, str_NAME, int_CIP, int_EAN13, int_CIP2, int_CIP3, " + "int_CIP4 FROM t_famille")
                .getResultList()) {
            Object[] r = (Object[]) o;
            b.produits.add(new Produit(s(r[0]), s(r[1]), s(r[2]), s(r[3]), s(r[4]), s(r[5]), s(r[6])));
            b.cip.put(s(r[0]), s(r[2]));
        }
        for (Object o : em.createNativeQuery("SELECT lg_DCI_ID, str_CODE, str_NAME, str_STATUT, "
                + "DATE_FORMAT(dt_CREATED, '%Y-%m-%d %H:%i:%s') FROM t_dci").getResultList()) {
            Object[] r = (Object[]) o;
            Dci d = new Dci(s(r[0]), s(r[1]), s(r[2]), r[3] == null ? null : s(r[3]), r[4] == null ? "" : s(r[4]));
            b.dcis.add(d);
            b.dciParId.put(d.id, d);
        }
        for (Object o : em
                .createNativeQuery(
                        "SELECT lg_FAMILLE_DCI_ID, lg_FAMILLE_ID, lg_DCI_ID, str_STATUT FROM " + "t_famille_dci")
                .getResultList()) {
            Object[] r = (Object[]) o;
            Lien x = new Lien(s(r[0]), s(r[1]), s(r[2]), r[3] == null ? null : s(r[3]));
            b.liens.add(x);
            b.liensParProduit.computeIfAbsent(x.produit, k -> new ArrayList<>()).add(x);
        }
        return b;
    }

    public Plan calculer(List<Ligne> lignes) {
        return calculer(lignes, false, lireBase());
    }

    static Plan calculer(List<Ligne> lignes, boolean vider, Base b) {
        return vider ? MiseAJourDci.calculerApresVidage(lignes, b.produits, b.dcis)
                : MiseAJourDci.calculer(lignes, b.produits, b.dcis, b.liens);
    }

    /** Empreinte verifiee a l'application : avec vidage, toute la base (DCI et liens) en fait partie. */
    static String empreinte(Plan p, Base b) {
        return p.vidage ? MiseAJourDci.empreinteVidage(p, b.dcis, b.liens) : p.empreinte();
    }

    static String regle(int r) {
        return r == 1 ? "CIP (PICODE)" : r == 2 ? "Ancien code (PSACIP)" : "Libellé";
    }

    private static String nomsDci(List<Lien> liens, Map<String, Dci> parId) {
        List<String> l = new ArrayList<>();
        for (Lien x : liens) {
            Dci d = parId.get(x.dci);
            l.add((d == null ? x.dci : d.code + " - " + d.nom) + (x.actif() ? "" : " (inactive)"));
        }
        return String.join(" ; ", l);
    }

    /** Apercu : rien n'est modifie. */
    public JSONObject apercu(List<Ligne> lignes) {
        return apercu(lignes, false);
    }

    /** Apercu, avec ou sans vidage des DCI existantes : rien n'est modifie. */
    public JSONObject apercu(List<Ligne> lignes, boolean vider) {
        Base b = lireBase();
        return apercu(calculer(lignes, vider, b), b);
    }

    private static List<Lien> liensActuels(Reconnu r, Base b) {
        return b.liensParProduit.getOrDefault(r.produit, new ArrayList<>());
    }

    static JSONObject apercu(Plan p, Base b) {
        JSONObject o = new JSONObject().put("success", true).put("lignes", p.lignes);
        Map<String, Integer> origines = new LinkedHashMap<>();
        for (String k : new String[] { MiseAJourDci.ORIGINE_CODE, MiseAJourDci.ORIGINE_NOM,
                MiseAJourDci.ORIGINE_A_CREER, MiseAJourDci.ORIGINE_SANS_NOM }) {
            origines.put(k, 0);
        }
        JSONArray parNom = new JSONArray();
        for (DciRetenue d : p.dci.values()) {
            origines.merge(d.origine, 1, Integer::sum);
            if (MiseAJourDci.ORIGINE_NOM.equals(d.origine)) {
                Dci base = b.dciParId.get(d.id);
                parNom.put(new JSONObject().put("code", d.code).put("nom", d.nom).put("codeBase", base.code)
                        .put("nomBase", base.nom));
            }
        }
        o.put("dci",
                new JSONObject().put("total", p.dci.size()).put("parCode", origines.get(MiseAJourDci.ORIGINE_CODE))
                        .put("parNom", origines.get(MiseAJourDci.ORIGINE_NOM))
                        .put("aCreer", origines.get(MiseAJourDci.ORIGINE_A_CREER))
                        .put("sansNom", origines.get(MiseAJourDci.ORIGINE_SANS_NOM)));
        o.put("dciReprisesParNom", parNom);
        int[][] regles = new int[4][4]; // [regle][reconnus, a modifier, deja a jour, ambigus]
        JSONArray produits = new JSONArray(), ambigus = new JSONArray();
        for (Reconnu r : p.produits) {
            regles[r.regle][0]++;
            if (r.ambigu()) {
                regles[r.regle][3]++;
                ambigus.put(new JSONObject().put("id", r.produit).put("cip", b.cip.getOrDefault(r.produit, ""))
                        .put("nom", r.nom).put("regle", regle(r.regle))
                        .put("dciPossibles", String.join(", ", r.codesDci))
                        .put("dciActuelle", nomsDci(liensActuels(r, b), b.dciParId)));
            } else if (r.aModifier()) {
                regles[r.regle][1]++;
                if (produits.length() < APERCU_MAX) {
                    produits.put(new JSONObject().put("id", r.produit).put("cip", b.cip.getOrDefault(r.produit, ""))
                            .put("nom", r.nom).put("regle", regle(r.regle))
                            .put("dciActuelle", nomsDci(liensActuels(r, b), b.dciParId)).put("codeDci", r.dci.code)
                            .put("nomDci", nomRetenu(r.dci, b)).put("origine", origine(r.dci, p.vidage, b)));
                }
            } else if (r.dejaAJour()) {
                regles[r.regle][2]++;
            }
        }
        JSONArray rg = new JSONArray();
        for (int k = 1; k <= 3; k++) {
            rg.put(new JSONObject().put("regle", regle(k)).put("reconnus", regles[k][0]).put("aModifier", regles[k][1])
                    .put("dejaAJour", regles[k][2]).put("ambigus", regles[k][3]));
        }
        o.put("regles", rg).put("produits", produits).put("ambigus", ambigus);
        List<Reconnu> m = p.aModifier();
        o.put("aModifier", m.size()).put("aCreer", p.aCreer().size()).put("aReactiver", p.aReactiver().size());
        JSONArray creees = new JSONArray();
        for (DciRetenue d : p.aCreer()) {
            creees.put(new JSONObject().put("code", d.code).put("nom", d.nomCree()));
        }
        o.put("dciACreer", creees).put("empreinte", empreinte(p, b)).put("vider", p.vidage);
        if (p.vidage) {
            o.put("vidage", vidage(p, b));
        }
        return o;
    }

    /** Vidage : ce qui est retire, et les produits qui n'auront plus de DCI. */
    static JSONObject vidage(Plan p, Base b) {
        List<Dci> dciApres = MiseAJourDci.dciApresVidage(p);
        List<Lien> liensApres = MiseAJourDci.liensApresVidage(p, b.liens);
        Set<String> ids = new HashSet<>(), idsLiens = new HashSet<>();
        int recreees = 0;
        for (Dci d : dciApres) {
            ids.add(d.id);
            recreees += b.dciParId.containsKey(d.id) ? 1 : 0;
        }
        for (Lien x : liensApres) {
            idsLiens.add(x.id);
        }
        int liensRetires = 0;
        for (Lien x : b.liens) {
            liensRetires += idsLiens.contains(x.id) ? 0 : 1;
        }
        Map<String, Reconnu> parProduit = new HashMap<>();
        for (Reconnu r : p.produits) {
            parProduit.put(r.produit, r);
        }
        Set<String> modifies = new HashSet<>();
        for (Reconnu r : p.aModifier()) {
            modifies.add(r.produit);
        }
        JSONArray sans = new JSONArray();
        int nbSans = 0;
        for (Produit pr : b.produits) {
            List<Lien> ls = b.liensParProduit.get(pr.id);
            if (ls == null || ls.isEmpty() || modifies.contains(pr.id)) {
                continue;
            }
            nbSans++;
            if (sans.length() < APERCU_MAX) {
                Reconnu r = parProduit.get(pr.id);
                String raison = r == null ? "Absent du fichier"
                        : r.ambigu() ? "Ambigu : " + String.join(", ", r.codesDci) : "DCI du fichier sans nom";
                sans.put(new JSONObject().put("id", pr.id).put("cip", b.cip.getOrDefault(pr.id, "")).put("nom", pr.nom)
                        .put("dciActuelle", nomsDci(ls, b.dciParId)).put("raison", raison));
            }
        }
        return new JSONObject().put("dciAvant", b.dcis.size()).put("liensAvant", b.liens.size())
                .put("dciApres", dciApres.size()).put("dciRecreees", recreees)
                .put("dciNouvelles", dciApres.size() - recreees).put("dciRetirees", b.dcis.size() - recreees)
                .put("liensApres", liensApres.size()).put("liensRetires", liensRetires).put("produitsSansDci", nbSans)
                .put("sansDci", sans);
    }

    private static String nomRetenu(DciRetenue d, Base b) {
        Dci base = d.id == null ? null : b.dciParId.get(d.id);
        return base != null ? base.nom : d.nomCree();
    }

    private static String origine(DciRetenue d, boolean vidage, Base b) {
        if (vidage) {
            return b.dciParId.containsKey(d.idFinal()) ? "recréée (code existant)" : "créée";
        }
        String o = MiseAJourDci.ORIGINE_CODE.equals(d.origine) ? "existante (code)"
                : MiseAJourDci.ORIGINE_NOM.equals(d.origine) ? "existante (nom)" : "créée";
        return d.aReactiver ? o + ", réactivée" : o;
    }

    private static <T> List<List<T>> paquets(Collection<T> c) {
        List<T> l = new ArrayList<>(c);
        List<List<T>> r = new ArrayList<>();
        for (int i = 0; i < l.size(); i += PAQUET) {
            r.add(l.subList(i, Math.min(l.size(), i + PAQUET)));
        }
        return r;
    }

    /**
     * Applique la mise a jour, si la base n'a pas change depuis l'apercu (meme empreinte). Tout ou rien.
     *
     * @return {success, lot, produits, dciCreees, dciReactivees} ou {success:false, msg}
     */
    public JSONObject appliquer(List<Ligne> lignes, String empreinte, String fichier, String userId) {
        return appliquer(lignes, false, empreinte, fichier, userId);
    }

    /** Application, avec ou sans vidage des DCI existantes. */
    public JSONObject appliquer(List<Ligne> lignes, boolean vider, String empreinte, String fichier, String userId) {
        Base b = lireBase();
        Plan p = calculer(lignes, vider, b);
        if (!empreinte(p, b).equals(empreinte)) {
            return new JSONObject().put("success", false).put("msg",
                    "Les DCI ou les produits ont changé depuis l'analyse : relancez l'analyse avant de mettre à jour.");
        }
        List<Reconnu> m = p.aModifier();
        if (m.isEmpty()) {
            return new JSONObject().put("success", false).put("msg", "Aucun produit à mettre à jour.");
        }
        if (vider) {
            return appliquerVidage(p, b, fichier, userId);
        }
        String lot = UUID.randomUUID().toString();
        List<DciRetenue> creees = p.aCreer(), reactivees = p.aReactiver();
        em.createNativeQuery("INSERT INTO t_dci_maj_lot (lg_LOT_ID, dt_CREATED, lg_USER_ID, str_FICHIER, int_LIGNES, "
                + "int_PRODUITS, int_DCI_CREEES, int_DCI_REACTIVEES) VALUES (?1, NOW(), ?2, ?3, ?4, ?5, ?6, ?7)")
                .setParameter(1, lot).setParameter(2, userId).setParameter(3, StringUtils.left(fichier, 255))
                .setParameter(4, p.lignes).setParameter(5, m.size()).setParameter(6, creees.size())
                .setParameter(7, reactivees.size()).executeUpdate();
        // 1. sauvegarde : produits touches et leurs liens d'avant
        for (List<Reconnu> q : paquets(m)) {
            StringBuilder sql = new StringBuilder(
                    "INSERT INTO t_dci_maj_produit (lg_LOT_ID, lg_FAMILLE_ID, lg_DCI_ID, int_REGLE) VALUES ");
            List<Object> v = new ArrayList<>();
            List<String> ids = new ArrayList<>();
            for (Reconnu r : q) {
                sql.append(v.isEmpty() ? "" : ", ").append("(?").append(v.size() + 1).append(", ?").append(v.size() + 2)
                        .append(", ?").append(v.size() + 3).append(", ?").append(v.size() + 4).append(')');
                v.add(lot);
                v.add(r.produit);
                v.add(r.dci.idFinal());
                v.add(r.regle);
                ids.add(r.produit);
            }
            executer(sql.toString(), v);
            em.createNativeQuery("INSERT INTO t_dci_maj_lien (lg_LOT_ID, lg_FAMILLE_DCI_ID, lg_FAMILLE_ID, lg_DCI_ID, "
                    + "str_STATUT, dt_CREATED, dt_UPDATED) SELECT ?1, lg_FAMILLE_DCI_ID, lg_FAMILLE_ID, lg_DCI_ID, "
                    + "str_STATUT, dt_CREATED, dt_UPDATED FROM t_famille_dci WHERE lg_FAMILLE_ID IN ?2")
                    .setParameter(1, lot).setParameter(2, ids).executeUpdate();
        }
        // 2. DCI creees et reactivees
        for (DciRetenue d : creees) {
            em.createNativeQuery(
                    "INSERT INTO t_dci (lg_DCI_ID, str_CODE, str_NAME, str_STATUT, dt_CREATED, dt_UPDATED) "
                            + "VALUES (?1, ?2, ?3, 'enable', NOW(), NULL)")
                    .setParameter(1, d.idFinal()).setParameter(2, StringUtils.left(d.code, MiseAJourDci.CODE_MAX))
                    .setParameter(3, d.nomCree()).executeUpdate();
            em.createNativeQuery(
                    "INSERT INTO t_dci_maj_dci (lg_LOT_ID, lg_DCI_ID, str_ACTION, str_STATUT_AVANT) VALUES "
                            + "(?1, ?2, 'creee', NULL)")
                    .setParameter(1, lot).setParameter(2, d.idFinal()).executeUpdate();
        }
        for (DciRetenue d : reactivees) {
            Object avant = em.createNativeQuery("SELECT str_STATUT FROM t_dci WHERE lg_DCI_ID = ?1")
                    .setParameter(1, d.id).getSingleResult();
            em.createNativeQuery("UPDATE t_dci SET str_STATUT = 'enable', dt_UPDATED = NOW() WHERE lg_DCI_ID = ?1")
                    .setParameter(1, d.id).executeUpdate();
            em.createNativeQuery(
                    "INSERT INTO t_dci_maj_dci (lg_LOT_ID, lg_DCI_ID, str_ACTION, str_STATUT_AVANT) VALUES "
                            + "(?1, ?2, 'reactivee', ?3)")
                    .setParameter(1, lot).setParameter(2, d.id).setParameter(3, avant == null ? null : avant.toString())
                    .executeUpdate();
        }
        // 3. liens : la DCI du fichier et elle seule (un seul lien par produit, meme en cas de doublon)
        List<Object[]> aCreer = new ArrayList<>();
        List<String> gardes = new ArrayList<>(), aReactiverLien = new ArrayList<>();
        for (Reconnu r : m) {
            String dci = r.dci.idFinal();
            Lien garde = r.lienGarde();
            if (garde == null) {
                aCreer.add(new Object[] { MiseAJourDci.idLienCree(r.produit, dci), r.produit, dci });
            } else {
                gardes.add(garde.id);
                if (!garde.actif()) {
                    aReactiverLien.add(garde.id);
                }
            }
        }
        for (List<Reconnu> q : paquets(m)) {
            List<String> ids = new ArrayList<>();
            for (Reconnu r : q) {
                ids.add(r.produit);
            }
            List<String> garder = new ArrayList<>();
            for (Reconnu r : q) {
                Lien g = r.lienGarde();
                if (g != null) {
                    garder.add(g.id);
                }
            }
            garder.add(""); // liste jamais vide
            em.createNativeQuery("DELETE FROM t_famille_dci WHERE lg_FAMILLE_ID IN ?1 AND lg_FAMILLE_DCI_ID NOT IN ?2")
                    .setParameter(1, ids).setParameter(2, garder).executeUpdate();
        }
        for (List<String> q : paquets(aReactiverLien)) {
            em.createNativeQuery("UPDATE t_famille_dci SET str_STATUT = 'enable', dt_UPDATED = NOW() WHERE "
                    + "lg_FAMILLE_DCI_ID IN ?1").setParameter(1, q).executeUpdate();
        }
        for (List<Object[]> q : paquets(aCreer)) {
            StringBuilder sql = new StringBuilder("INSERT INTO t_famille_dci (lg_FAMILLE_DCI_ID, lg_FAMILLE_ID, "
                    + "lg_DCI_ID, str_STATUT, dt_CREATED, dt_UPDATED) VALUES ");
            List<Object> v = new ArrayList<>();
            for (Object[] x : q) {
                sql.append(v.isEmpty() ? "" : ", ").append("(?").append(v.size() + 1).append(", ?").append(v.size() + 2)
                        .append(", ?").append(v.size() + 3).append(", 'enable', NOW(), NULL)");
                v.add(x[0]);
                v.add(x[1]);
                v.add(x[2]);
            }
            sql.append(" ON DUPLICATE KEY UPDATE lg_FAMILLE_ID = VALUES(lg_FAMILLE_ID), lg_DCI_ID = VALUES(lg_DCI_ID), "
                    + "str_STATUT = 'enable', dt_UPDATED = NOW()");
            executer(sql.toString(), v);
        }
        return new JSONObject().put("success", true).put("lot", lot).put("produits", m.size())
                .put("dciCreees", creees.size()).put("dciReactivees", reactivees.size());
    }

    /**
     * Vidage : toutes les DCI et tous les liens sont sauvegardes dans le lot, retires, puis seules les DCI des produits
     * reconnus sont recreees (un lien par produit). Une DCI ou un lien repris garde sa date de creation.
     */
    JSONObject appliquerVidage(Plan p, Base b, String fichier, String userId) {
        List<Reconnu> m = p.aModifier();
        List<Dci> dciApres = MiseAJourDci.dciApresVidage(p);
        List<Lien> liensApres = MiseAJourDci.liensApresVidage(p, b.liens);
        JSONObject v = vidage(p, b);
        String lot = UUID.randomUUID().toString();
        em.createNativeQuery("INSERT INTO t_dci_maj_lot (lg_LOT_ID, dt_CREATED, lg_USER_ID, str_FICHIER, int_LIGNES, "
                + "int_PRODUITS, int_DCI_CREEES, int_DCI_REACTIVEES, int_VIDAGE, int_DCI_RETIREES, int_LIENS_RETIRES, "
                + "str_EMPREINTE_APRES) VALUES (?1, NOW(), ?2, ?3, ?4, ?5, ?6, 0, 1, ?7, ?8, ?9)").setParameter(1, lot)
                .setParameter(2, userId).setParameter(3, StringUtils.left(fichier, 255)).setParameter(4, p.lignes)
                .setParameter(5, m.size()).setParameter(6, v.getInt("dciNouvelles"))
                .setParameter(7, v.getInt("dciRetirees")).setParameter(8, v.getInt("liensRetires"))
                .setParameter(9, MiseAJourDci.etat(dciApres, liensApres)).executeUpdate();
        // 1. sauvegarde : produits mis a jour, toutes les DCI, tous les liens
        for (List<Reconnu> q : paquets(m)) {
            StringBuilder sql = new StringBuilder(
                    "INSERT INTO t_dci_maj_produit (lg_LOT_ID, lg_FAMILLE_ID, lg_DCI_ID, int_REGLE) VALUES ");
            List<Object> val = new ArrayList<>();
            for (Reconnu r : q) {
                sql.append(val.isEmpty() ? "" : ", ").append("(?").append(val.size() + 1).append(", ?")
                        .append(val.size() + 2).append(", ?").append(val.size() + 3).append(", ?")
                        .append(val.size() + 4).append(')');
                val.add(lot);
                val.add(r.produit);
                val.add(r.dci.idFinal());
                val.add(r.regle);
            }
            executer(sql.toString(), val);
        }
        em.createNativeQuery("INSERT INTO t_dci_maj_dci_avant (lg_LOT_ID, lg_DCI_ID, str_CODE, str_NAME, str_STATUT, "
                + "dt_CREATED, dt_UPDATED) SELECT ?1, lg_DCI_ID, str_CODE, str_NAME, str_STATUT, dt_CREATED, dt_UPDATED "
                + "FROM t_dci").setParameter(1, lot).executeUpdate();
        em.createNativeQuery("INSERT INTO t_dci_maj_lien (lg_LOT_ID, lg_FAMILLE_DCI_ID, lg_FAMILLE_ID, lg_DCI_ID, "
                + "str_STATUT, dt_CREATED, dt_UPDATED) SELECT ?1, lg_FAMILLE_DCI_ID, lg_FAMILLE_ID, lg_DCI_ID, "
                + "str_STATUT, dt_CREATED, dt_UPDATED FROM t_famille_dci").setParameter(1, lot).executeUpdate();
        // 2. vidage
        em.createNativeQuery("DELETE FROM t_famille_dci").executeUpdate();
        em.createNativeQuery("DELETE FROM t_dci").executeUpdate();
        // 3. DCI recreees (date de creation d'avant pour un code existant) et liens
        for (List<Dci> q : paquets(dciApres)) {
            StringBuilder sql = new StringBuilder(
                    "INSERT INTO t_dci (lg_DCI_ID, str_CODE, str_NAME, str_STATUT, dt_CREATED, dt_UPDATED) VALUES ");
            List<Object> val = new ArrayList<>();
            for (Dci d : q) {
                sql.append(val.isEmpty() ? "" : ", ").append("(?").append(val.size() + 1).append(", ?")
                        .append(val.size() + 2).append(", ?").append(val.size() + 3).append(", 'enable', NOW(), NULL)");
                val.add(d.id);
                val.add(d.code);
                val.add(d.nom);
            }
            executer(sql.toString(), val);
        }
        em.createNativeQuery("UPDATE t_dci d JOIN t_dci_maj_dci_avant a ON a.lg_LOT_ID = ?1 AND a.lg_DCI_ID = "
                + "d.lg_DCI_ID SET d.dt_CREATED = a.dt_CREATED, d.dt_UPDATED = NOW()").setParameter(1, lot)
                .executeUpdate();
        for (List<Lien> q : paquets(liensApres)) {
            StringBuilder sql = new StringBuilder("INSERT INTO t_famille_dci (lg_FAMILLE_DCI_ID, lg_FAMILLE_ID, "
                    + "lg_DCI_ID, str_STATUT, dt_CREATED, dt_UPDATED) VALUES ");
            List<Object> val = new ArrayList<>();
            for (Lien x : q) {
                sql.append(val.isEmpty() ? "" : ", ").append("(?").append(val.size() + 1).append(", ?")
                        .append(val.size() + 2).append(", ?").append(val.size() + 3).append(", 'enable', NOW(), NULL)");
                val.add(x.id);
                val.add(x.produit);
                val.add(x.dci);
            }
            executer(sql.toString(), val);
        }
        /* lien repris : sa date de creation d'avant (le declencheur d'insertion met la date du jour) */
        em.createNativeQuery("UPDATE t_famille_dci fd JOIN t_dci_maj_lien s ON s.lg_LOT_ID = ?1 AND "
                + "s.lg_FAMILLE_DCI_ID = fd.lg_FAMILLE_DCI_ID SET fd.dt_CREATED = s.dt_CREATED").setParameter(1, lot)
                .executeUpdate();
        return new JSONObject().put("success", true).put("lot", lot).put("vider", true).put("produits", m.size())
                .put("dciCreees", v.getInt("dciNouvelles")).put("dciRecreees", v.getInt("dciRecreees"))
                .put("dciReactivees", 0).put("dciRetirees", v.getInt("dciRetirees"))
                .put("liensRetires", v.getInt("liensRetires")).put("produitsSansDci", v.getInt("produitsSansDci"));
    }

    private void executer(String sql, List<Object> v) {
        Query q = em.createNativeQuery(sql);
        for (int i = 0; i < v.size(); i++) {
            q.setParameter(i + 1, v.get(i));
        }
        q.executeUpdate();
    }

    /** Historique des mises a jour (les plus recentes d'abord) ; seule la derniere non annulee peut etre annulee. */
    public JSONObject historique() {
        JSONArray a = new JSONArray();
        String annulable = null;
        List<?> l = em.createNativeQuery("SELECT l.lg_LOT_ID, DATE_FORMAT(l.dt_CREATED, '%d/%m/%Y %H:%i'), "
                + "TRIM(CONCAT(COALESCE(u.str_FIRST_NAME, ''), ' ', COALESCE(u.str_LAST_NAME, ''))), l.str_FICHIER, "
                + "l.int_LIGNES, l.int_PRODUITS, l.int_DCI_CREEES, l.int_DCI_REACTIVEES, "
                + "DATE_FORMAT(l.dt_ANNULE, '%d/%m/%Y %H:%i'), l.int_PRODUITS_RETABLIS, l.int_VIDAGE, l.int_DCI_RETIREES, "
                + "l.int_LIENS_RETIRES FROM t_dci_maj_lot l "
                + "LEFT JOIN t_user u ON u.lg_USER_ID = l.lg_USER_ID ORDER BY l.dt_CREATED DESC, l.lg_LOT_ID LIMIT 50")
                .getResultList();
        for (Object o : l) {
            Object[] r = (Object[]) o;
            if (annulable == null && r[8] == null) {
                annulable = s(r[0]);
            }
            a.put(new JSONObject().put("lot", s(r[0])).put("date", s(r[1])).put("utilisateur", s(r[2]))
                    .put("fichier", s(r[3])).put("lignes", ((Number) r[4]).intValue())
                    .put("produits", ((Number) r[5]).intValue()).put("dciCreees", ((Number) r[6]).intValue())
                    .put("dciReactivees", ((Number) r[7]).intValue()).put("annule", r[8] == null ? "" : s(r[8]))
                    .put("produitsRetablis", r[9] == null ? JSONObject.NULL : ((Number) r[9]).intValue())
                    .put("vider", ((Number) r[10]).intValue() == 1).put("dciRetirees", ((Number) r[11]).intValue())
                    .put("liensRetires", ((Number) r[12]).intValue()));
        }
        for (int i = 0; i < a.length(); i++) {
            JSONObject x = a.getJSONObject(i);
            x.put("annulable", x.getString("lot").equals(annulable));
        }
        return new JSONObject().put("success", true).put("data", a);
    }

    /**
     * Annule la derniere mise a jour : chaque produit touche retrouve ses liens d'avant, sauf s'il a ete modifie depuis
     * (il n'a plus exactement la DCI du lot) ; les DCI creees ou reactivees par le lot, plus liees a aucun produit,
     * sont retirees ou remises dans leur etat.
     */
    /**
     * Annulation d'un vidage : DCI et liens d'avant remis exactement (statut et dates de creation compris), si rien n'a
     * change depuis le vidage ; sinon refus (les changements faits depuis seraient perdus).
     */
    JSONObject annulerVidage(String lot, String userId) {
        Object apres = em.createNativeQuery("SELECT str_EMPREINTE_APRES FROM t_dci_maj_lot WHERE lg_LOT_ID = ?1")
                .setParameter(1, lot).getSingleResult();
        Base b = lireBase();
        if (apres == null || !MiseAJourDci.etat(b.dcis, b.liens).equals(apres.toString())) {
            return new JSONObject().put("success", false).put("msg", "Des DCI ou des liens ont été modifiés depuis "
                    + "cette mise à jour : l'annulation les effacerait. Annulation refusée.");
        }
        int produits = ((Number) em.createNativeQuery("SELECT COUNT(*) FROM t_dci_maj_produit WHERE lg_LOT_ID = ?1")
                .setParameter(1, lot).getSingleResult()).intValue();
        int dciAvant = ((Number) em.createNativeQuery("SELECT COUNT(*) FROM t_dci_maj_dci_avant WHERE lg_LOT_ID = ?1")
                .setParameter(1, lot).getSingleResult()).intValue();
        int nouvelles = ((Number) em
                .createNativeQuery("SELECT COUNT(*) FROM t_dci d WHERE NOT EXISTS (SELECT 1 FROM "
                        + "t_dci_maj_dci_avant a WHERE a.lg_LOT_ID = ?1 AND a.lg_DCI_ID = d.lg_DCI_ID)")
                .setParameter(1, lot).getSingleResult()).intValue();
        em.createNativeQuery("DELETE FROM t_famille_dci").executeUpdate();
        em.createNativeQuery("DELETE FROM t_dci").executeUpdate();
        em.createNativeQuery("INSERT INTO t_dci (lg_DCI_ID, str_CODE, str_NAME, str_STATUT, dt_CREATED, dt_UPDATED) "
                + "SELECT lg_DCI_ID, str_CODE, str_NAME, str_STATUT, dt_CREATED, dt_UPDATED FROM t_dci_maj_dci_avant "
                + "WHERE lg_LOT_ID = ?1").setParameter(1, lot).executeUpdate();
        em.createNativeQuery("INSERT INTO t_famille_dci (lg_FAMILLE_DCI_ID, lg_FAMILLE_ID, lg_DCI_ID, str_STATUT, "
                + "dt_CREATED, dt_UPDATED) SELECT lg_FAMILLE_DCI_ID, lg_FAMILLE_ID, lg_DCI_ID, str_STATUT, dt_CREATED, "
                + "dt_UPDATED FROM t_dci_maj_lien WHERE lg_LOT_ID = ?1").setParameter(1, lot).executeUpdate();
        /* le declencheur d'insertion impose « enable » et la date du jour : statut et date de creation d'avant remis */
        em.createNativeQuery("UPDATE t_famille_dci fd JOIN t_dci_maj_lien s ON s.lg_LOT_ID = ?1 AND "
                + "s.lg_FAMILLE_DCI_ID = fd.lg_FAMILLE_DCI_ID SET fd.str_STATUT = s.str_STATUT, "
                + "fd.dt_CREATED = s.dt_CREATED").setParameter(1, lot).executeUpdate();
        em.createNativeQuery("UPDATE t_dci_maj_lot SET dt_ANNULE = NOW(), lg_USER_ANNULE = ?2, "
                + "int_PRODUITS_RETABLIS = ?3 WHERE lg_LOT_ID = ?1").setParameter(1, lot).setParameter(2, userId)
                .setParameter(3, produits).executeUpdate();
        return new JSONObject().put("success", true).put("vider", true).put("produitsRetablis", produits)
                .put("produitsLaisses", 0).put("dciRetirees", nouvelles).put("dciRemises", dciAvant);
    }

    public JSONObject annuler(String lot, String userId) {
        List<?> der = em.createNativeQuery("SELECT lg_LOT_ID FROM t_dci_maj_lot WHERE dt_ANNULE IS NULL ORDER BY "
                + "dt_CREATED DESC, lg_LOT_ID LIMIT 1").getResultList();
        if (der.isEmpty() || !der.get(0).toString().equals(lot)) {
            return new JSONObject().put("success", false).put("msg",
                    "Seule la dernière mise à jour non annulée peut être annulée.");
        }
        Number vidage = (Number) em.createNativeQuery("SELECT int_VIDAGE FROM t_dci_maj_lot WHERE lg_LOT_ID = ?1")
                .setParameter(1, lot).getSingleResult();
        if (vidage.intValue() == 1) {
            return annulerVidage(lot, userId);
        }
        Map<String, String> touches = new LinkedHashMap<>();
        for (Object o : em
                .createNativeQuery("SELECT lg_FAMILLE_ID, lg_DCI_ID FROM t_dci_maj_produit WHERE " + "lg_LOT_ID = ?1")
                .setParameter(1, lot).getResultList()) {
            Object[] r = (Object[]) o;
            touches.put(s(r[0]), s(r[1]));
        }
        Map<String, List<String[]>> actuels = new HashMap<>();
        for (List<String> q : paquets(touches.keySet())) {
            for (Object o : em.createNativeQuery("SELECT lg_FAMILLE_ID, lg_DCI_ID, COALESCE(str_STATUT, '') FROM "
                    + "t_famille_dci WHERE lg_FAMILLE_ID IN ?1").setParameter(1, q).getResultList()) {
                Object[] r = (Object[]) o;
                actuels.computeIfAbsent(s(r[0]), k -> new ArrayList<>()).add(new String[] { s(r[1]), s(r[2]) });
            }
        }
        List<String> retablis = new ArrayList<>();
        for (Map.Entry<String, String> e : touches.entrySet()) {
            List<String[]> a = actuels.getOrDefault(e.getKey(), new ArrayList<>());
            if (a.size() == 1 && a.get(0)[0].equals(e.getValue())
                    && (a.get(0)[1].isEmpty() || "enable".equals(a.get(0)[1]))) {
                retablis.add(e.getKey());
            }
        }
        for (List<String> q : paquets(retablis)) {
            em.createNativeQuery("DELETE FROM t_famille_dci WHERE lg_FAMILLE_ID IN ?1").setParameter(1, q)
                    .executeUpdate();
            em.createNativeQuery("INSERT INTO t_famille_dci (lg_FAMILLE_DCI_ID, lg_FAMILLE_ID, lg_DCI_ID, str_STATUT, "
                    + "dt_CREATED, dt_UPDATED) SELECT lg_FAMILLE_DCI_ID, lg_FAMILLE_ID, lg_DCI_ID, str_STATUT, "
                    + "dt_CREATED, dt_UPDATED FROM t_dci_maj_lien WHERE lg_LOT_ID = ?1 AND lg_FAMILLE_ID IN ?2")
                    .setParameter(1, lot).setParameter(2, q).executeUpdate();
            /*
             * le declencheur d'insertion de t_famille_dci impose « enable » et la date du jour : statut et date de
             * creation d'avant sont remis ; dt_UPDATED prend la date de l'annulation (declencheur de mise a jour)
             */
            em.createNativeQuery("UPDATE t_famille_dci fd JOIN t_dci_maj_lien s ON s.lg_LOT_ID = ?1 AND "
                    + "s.lg_FAMILLE_DCI_ID = fd.lg_FAMILLE_DCI_ID SET fd.str_STATUT = s.str_STATUT, "
                    + "fd.dt_CREATED = s.dt_CREATED WHERE fd.lg_FAMILLE_ID IN ?2").setParameter(1, lot)
                    .setParameter(2, q).executeUpdate();
        }
        int dciRetirees = 0;
        for (Object o : em
                .createNativeQuery(
                        "SELECT lg_DCI_ID, str_ACTION, str_STATUT_AVANT FROM t_dci_maj_dci WHERE " + "lg_LOT_ID = ?1")
                .setParameter(1, lot).getResultList()) {
            Object[] r = (Object[]) o;
            Number liees = (Number) em.createNativeQuery("SELECT COUNT(*) FROM t_famille_dci WHERE lg_DCI_ID = ?1")
                    .setParameter(1, s(r[0])).getSingleResult();
            if (liees.intValue() > 0) {
                continue;
            }
            if ("creee".equals(s(r[1]))) {
                dciRetirees += em.createNativeQuery("DELETE FROM t_dci WHERE lg_DCI_ID = ?1").setParameter(1, s(r[0]))
                        .executeUpdate();
            } else {
                dciRetirees += em
                        .createNativeQuery(
                                "UPDATE t_dci SET str_STATUT = ?2, dt_UPDATED = NOW() WHERE " + "lg_DCI_ID = ?1")
                        .setParameter(1, s(r[0])).setParameter(2, r[2] == null ? null : s(r[2])).executeUpdate();
            }
        }
        em.createNativeQuery("UPDATE t_dci_maj_lot SET dt_ANNULE = NOW(), lg_USER_ANNULE = ?2, "
                + "int_PRODUITS_RETABLIS = ?3 WHERE lg_LOT_ID = ?1").setParameter(1, lot).setParameter(2, userId)
                .setParameter(3, retablis.size()).executeUpdate();
        Set<String> laisses = new HashSet<>(touches.keySet());
        laisses.removeAll(retablis);
        return new JSONObject().put("success", true).put("produitsRetablis", retablis.size())
                .put("produitsLaisses", laisses.size()).put("dciRetirees", dciRetirees);
    }
}
